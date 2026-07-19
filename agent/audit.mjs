// Audit engine: runs rule-based SEO checks over the latest crawl/GSC/PSI data,
// merges findings into the persistent `issues` table (auto-resolves fixed ones),
// scores priority by severity x page impressions, exports data/issues-latest.json.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, today } from '../lib/db.mjs';
import { ROOT, SITE_ORIGIN, loadSeedsConfig } from '../lib/config.mjs';

const db = openDb();
const date = today();
const { locales = [] } = loadSeedsConfig();

const crawlDate = db.prepare('SELECT MAX(date) d FROM crawl_pages').get().d;
if (!crawlDate) {
  console.error('No crawl data — run "npm run collect:crawl" first.');
  process.exit(1);
}
const pages = db.prepare('SELECT * FROM crawl_pages WHERE date = ?').all(crawlDate);
const findings = [];
const add = (category, url, severity, title, detail = null) =>
  findings.push({ category, url, severity, title, detail });

const pathOf = (u) => u.replace(SITE_ORIGIN, '') || '/';
const isLocalized = (u) => {
  const seg = pathOf(u).split('/')[1];
  return locales.includes(seg);
};

// --- Per-page rules ---
const titles = new Map();
const descs = new Map();
for (const p of pages) {
  if (p.status !== 200) {
    add('http-status', p.url, 'critical', `Sitemap URL returns HTTP ${p.status}`,
      p.final_url ? `redirects to ${p.final_url}` : null);
    continue;
  }
  if (p.final_url) add('sitemap-redirect', p.url, 'high', 'Sitemap URL redirects', `→ ${p.final_url}`);
  if (!p.title) add('missing-title', p.url, 'high', 'Missing <title>');
  else {
    if (p.title.length > 65) add('title-too-long', p.url, 'low', `Title ${p.title.length} chars (may truncate in SERP)`, p.title);
    (titles.get(p.title) ?? titles.set(p.title, []).get(p.title)).push(p.url);
  }
  if (!p.meta_desc) add('missing-meta-desc', p.url, 'medium', 'Missing meta description');
  else (descs.get(p.meta_desc) ?? descs.set(p.meta_desc, []).get(p.meta_desc)).push(p.url);
  if (!p.canonical) add('missing-canonical', p.url, 'high', 'Missing canonical tag');
  else if (p.canonical !== p.url && p.canonical !== p.url + '/' && p.canonical + '/' !== p.url)
    add('canonical-mismatch', p.url, 'high', 'Canonical points elsewhere', `canonical: ${p.canonical}`);
  if (p.robots_meta?.includes('noindex')) add('noindex-in-sitemap', p.url, 'critical', 'noindex page listed in sitemap', p.robots_meta);
  if (p.h1_count === 0) add('missing-h1', p.url, 'medium', 'Missing H1');
  if (p.h1_count > 1) add('multiple-h1', p.url, 'low', `${p.h1_count} H1 tags`);
  if (p.word_count < 150) add('thin-content', p.url, 'medium', `Thin content (${p.word_count} words)`);
  if (isLocalized(p.url) && p.hreflang_count === 0)
    add('missing-hreflang', p.url, 'high', 'Localized page without hreflang tags');
  if (p.images_no_alt > 0) add('images-no-alt', p.url, 'low', `${p.images_no_alt} images without alt text`);
  if (!p.schema_types && !isLocalized(p.url))
    add('missing-schema', p.url, 'medium', 'No JSON-LD structured data');
  if (p.response_ms > 3000) add('slow-response', p.url, 'medium', `Slow response (${p.response_ms}ms)`);
}
for (const [title, urls] of titles) {
  if (urls.length > 1)
    add('duplicate-title', urls[0], 'high', `Duplicate title on ${urls.length} pages`,
      `"${title}" also on: ${urls.slice(1, 6).join(', ')}`);
}
for (const [desc, urls] of descs) {
  if (urls.length > 1)
    add('duplicate-meta-desc', urls[0], 'medium', `Duplicate meta description on ${urls.length} pages`,
      urls.slice(1, 6).join(', '));
}

// --- Broken internal links ---
for (const l of db.prepare('SELECT * FROM crawl_links WHERE date = ? AND (status >= 400 OR status = 0)').all(crawlDate)) {
  add('broken-link', l.url, 'high', `Broken internal link (HTTP ${l.status})`, `linked from ${l.found_on}`);
}

// --- Indexation: pages Google won't index ---
const idxDate = db.prepare('SELECT MAX(date) d FROM index_status').get().d;
if (idxDate) {
  const notIndexed = db.prepare(
    `SELECT url, coverage_state FROM index_status
     WHERE date = ? AND coverage_state IS NOT NULL AND coverage_state NOT LIKE '%indexed%'`
  ).all(idxDate);
  for (const r of notIndexed) add('not-indexed', r.url, 'high', 'Not indexed by Google', r.coverage_state);
}

// --- Performance (PSI) ---
const psiDate = db.prepare('SELECT MAX(date) d FROM psi').get().d;
if (psiDate) {
  for (const r of db.prepare('SELECT * FROM psi WHERE date = ?').all(psiDate)) {
    const full = SITE_ORIGIN + r.url;
    if (r.perf_score !== null && r.perf_score < 60)
      add('low-perf-score', full, 'medium', `Lighthouse performance ${r.perf_score}/100 (mobile)`, r.url);
    const lcp = r.field_lcp_ms ?? r.lcp_ms;
    if (lcp && lcp > 2500) add('poor-lcp', full, 'medium', `LCP ${(lcp / 1000).toFixed(1)}s (target < 2.5s)`, r.url);
    if (r.field_inp_ms && r.field_inp_ms > 200) add('poor-inp', full, 'medium', `INP ${r.field_inp_ms}ms (target < 200ms)`, r.url);
  }
}

// --- Merge into issues table ---
const weights = { critical: 100, high: 40, medium: 15, low: 5 };
const imprByPage = new Map(
  db.prepare(
    `SELECT page, SUM(impressions) i FROM rankings
     WHERE date >= date('now', '-28 days') GROUP BY page`
  ).all().map((r) => [r.page, r.i])
);
const upsert = db.prepare(`
  INSERT INTO issues (category, url, severity, title, detail, priority, status, first_seen, last_seen)
  VALUES (@category, @url, @severity, @title, @detail, @priority, 'open', @date, @date)
  ON CONFLICT(category, url) DO UPDATE SET
    severity = excluded.severity, title = excluded.title, detail = excluded.detail,
    priority = excluded.priority, last_seen = excluded.last_seen,
    status = CASE WHEN issues.status = 'resolved' THEN 'open' ELSE issues.status END
`);
db.transaction(() => {
  for (const f of findings) {
    const priority = weights[f.severity] * (1 + Math.log10(1 + (imprByPage.get(f.url) ?? 0)));
    upsert.run({ ...f, priority, date });
  }
  // Auto-resolve open issues that no longer appear
  db.prepare(
    `UPDATE issues SET status = 'resolved', fix_note = COALESCE(fix_note, 'auto-resolved: no longer detected ' || ?)
     WHERE status IN ('open', 'fixed') AND last_seen < ?`
  ).run(date, date);
})();

const open = db.prepare(
  `SELECT id, category, url, severity, title, detail, priority FROM issues
   WHERE status = 'open' ORDER BY priority DESC`
).all();
writeFileSync(join(ROOT, 'data', 'issues-latest.json'), JSON.stringify({ date, crawlDate, open }, null, 2));

const bySev = {};
for (const i of open) bySev[i.severity] = (bySev[i.severity] ?? 0) + 1;
console.log(`Audit complete (crawl of ${crawlDate}): ${open.length} open issues`);
for (const s of ['critical', 'high', 'medium', 'low']) if (bySev[s]) console.log(`  ${s}: ${bySev[s]}`);
console.log('\nTop 10 by priority:');
for (const i of open.slice(0, 10)) {
  console.log(`  [#${i.id}] ${i.severity.toUpperCase().padEnd(8)} ${i.title}  →  ${i.url}`);
}
