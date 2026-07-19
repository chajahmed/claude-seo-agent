// PageSpeed Insights (Lighthouse lab + CrUX field data) for key pages.
// Free API; set PSI_API_KEY in .env for a reliable quota (keyless gets 429 fast).
import { openDb, today } from '../lib/db.mjs';
import { SITE_ORIGIN, loadSeedsConfig } from '../lib/config.mjs';

const { psiPages } = loadSeedsConfig();
const key = process.env.PSI_API_KEY ? `&key=${process.env.PSI_API_KEY}` : '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const db = openDb();
const date = today();
const upsert = db.prepare(`
  INSERT OR REPLACE INTO psi
  (date, url, strategy, perf_score, lcp_ms, cls, tbt_ms, fcp_ms, ttfb_ms,
   field_lcp_ms, field_inp_ms, field_cls)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

console.log(`PSI: testing ${psiPages.length} pages (mobile)...`);
for (const path of psiPages) {
  const url = SITE_ORIGIN + path;
  try {
    const res = await fetch(
      `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance${key}`
    );
    if (!res.ok) {
      await res.arrayBuffer().catch(() => {});
      console.error(`  FAIL ${path}: HTTP ${res.status}${res.status === 429 && !key ? ' — keyless quota exhausted; create a free API key (enable "PageSpeed Insights API" in any Google Cloud project) and set PSI_API_KEY in .env' : ''}`);
      await sleep(10000);
      continue;
    }
    const data = await res.json();
    const lh = data.lighthouseResult;
    const audits = lh?.audits ?? {};
    const num = (id) => Math.round(audits[id]?.numericValue ?? 0) || null;
    const field = data.loadingExperience?.metrics ?? {};
    upsert.run(
      date, path, 'mobile',
      lh ? Math.round((lh.categories?.performance?.score ?? 0) * 100) : null,
      num('largest-contentful-paint'),
      audits['cumulative-layout-shift']?.numericValue ?? null,
      num('total-blocking-time'),
      num('first-contentful-paint'),
      num('server-response-time'),
      field.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null,
      field.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
      field.CUMULATIVE_LAYOUT_SHIFT_SCORE ? field.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : null
    );
    const score = lh ? Math.round((lh.categories?.performance?.score ?? 0) * 100) : '?';
    console.log(`  ${String(score).padStart(3)}  ${path}`);
  } catch (err) {
    console.error(`  FAIL ${path}: ${err.message}`);
  }
  await sleep(8000);
}
console.log('Done.');
