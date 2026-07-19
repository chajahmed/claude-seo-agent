// Full-site crawl of every sitemap URL: on-page facts into crawl_pages,
// plus status checks of internal links that point outside the sitemap.
import * as cheerio from 'cheerio';
import { openDb, today } from '../lib/db.mjs';
import { SITE_ORIGIN } from '../lib/config.mjs';

const CONCURRENCY = 5;
const UA = 'Mozilla/5.0 (compatible; claude-seo-agent/1.0)';

async function sitemapUrls() {
  const res = await fetch(`${SITE_ORIGIN}/sitemap.xml`, { headers: { 'user-agent': UA } });
  if (!res.ok) throw new Error(`sitemap fetch failed: HTTP ${res.status} — is ${SITE_ORIGIN}/sitemap.xml live?`);
  const xml = await res.text();
  let urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  // Sitemap index? Fetch each child sitemap.
  if (xml.includes('<sitemapindex')) {
    const children = urls;
    urls = [];
    for (const child of children) {
      const r = await fetch(child, { headers: { 'user-agent': UA } });
      if (!r.ok) { await r.arrayBuffer().catch(() => {}); continue; }
      urls.push(...[...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
    }
  }
  if (urls.length === 0) throw new Error('no <loc> entries found in sitemap');
  return urls;
}

function analyze(url, html, status, finalUrl, ms) {
  const $ = cheerio.load(html);
  const schemaTypes = new Set();
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const parsed = JSON.parse($(el).text());
      for (const node of [].concat(parsed['@graph'] ?? parsed)) {
        for (const t of [].concat(node?.['@type'] ?? [])) schemaTypes.add(t);
      }
    } catch { /* malformed JSON-LD is itself reported via missing type */ }
  });
  const internal = new Set();
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    if (href.startsWith('/') && !href.startsWith('//')) internal.add(href.split('#')[0]);
    else if (href.startsWith(SITE_ORIGIN)) internal.add(href.slice(SITE_ORIGIN.length).split('#')[0] || '/');
  });
  return {
    url,
    status,
    final_url: finalUrl === url ? null : finalUrl,
    title: $('title').first().text().trim() || null,
    meta_desc: $('meta[name="description"]').attr('content')?.trim() || null,
    canonical: $('link[rel="canonical"]').attr('href') || null,
    robots_meta: $('meta[name="robots"]').attr('content') || null,
    h1: $('h1').first().text().trim() || null,
    h1_count: $('h1').length,
    word_count: $('body').text().split(/\s+/).filter(Boolean).length,
    hreflang_count: $('link[rel="alternate"][hreflang]').length,
    internal_links: internal.size,
    images_no_alt: $('img:not([alt]), img[alt=""]').length,
    schema_types: [...schemaTypes].join(',') || null,
    response_ms: ms,
    links: internal,
  };
}

async function crawlOne(url) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
    const html = await res.text();
    return analyze(url, html, res.status, res.url, Date.now() - t0);
  } catch (err) {
    return { url, status: 0, final_url: null, title: null, meta_desc: null, canonical: null,
      robots_meta: null, h1: null, h1_count: 0, word_count: 0, hreflang_count: 0,
      internal_links: 0, images_no_alt: 0, schema_types: null,
      response_ms: Date.now() - t0, links: new Set(), error: err.message };
  }
}

async function pool(items, worker, size) {
  const results = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (i < items.length) {
        const idx = i++;
        results[idx] = await worker(items[idx], idx);
      }
    })
  );
  return results;
}

const db = openDb();
const date = today();
const urls = await sitemapUrls();
console.log(`Crawling ${urls.length} sitemap URLs (concurrency ${CONCURRENCY})...`);

let done = 0;
const pages = await pool(urls, async (u) => {
  const p = await crawlOne(u);
  if (++done % 50 === 0) console.log(`  ...${done}/${urls.length}`);
  return p;
}, CONCURRENCY);

const upsert = db.prepare(`
  INSERT OR REPLACE INTO crawl_pages
  (date, url, status, final_url, title, meta_desc, canonical, robots_meta, h1, h1_count,
   word_count, hreflang_count, internal_links, images_no_alt, schema_types, response_ms)
  VALUES (@date, @url, @status, @final_url, @title, @meta_desc, @canonical, @robots_meta,
   @h1, @h1_count, @word_count, @hreflang_count, @internal_links, @images_no_alt,
   @schema_types, @response_ms)
`);
db.transaction(() => {
  for (const p of pages) upsert.run({ date, ...p, links: undefined });
})();

// Check internal links that aren't in the sitemap (possible 404s / redirects)
const sitemapPaths = new Set(urls.map((u) => u.replace(SITE_ORIGIN, '') || '/'));
const extra = new Map();
for (const p of pages) {
  for (const link of p.links ?? []) {
    if (link && !sitemapPaths.has(link) && !extra.has(link)) extra.set(link, p.url);
  }
}
const toCheck = [...extra.entries()].slice(0, 150);
console.log(`Checking ${toCheck.length} internal links outside the sitemap...`);
const upsertLink = db.prepare(
  'INSERT OR REPLACE INTO crawl_links (date, url, status, found_on) VALUES (?, ?, ?, ?)'
);
await pool(toCheck, async ([path, foundOn]) => {
  try {
    const res = await fetch(SITE_ORIGIN + path, { headers: { 'user-agent': UA }, redirect: 'manual' });
    await res.arrayBuffer().catch(() => {}); // consume body so the process can exit
    upsertLink.run(date, path, res.status, foundOn);
  } catch {
    upsertLink.run(date, path, 0, foundOn);
  }
}, CONCURRENCY);

const bad = pages.filter((p) => p.status !== 200).length;
console.log(`Done. ${pages.length} pages crawled, ${bad} non-200.`);
