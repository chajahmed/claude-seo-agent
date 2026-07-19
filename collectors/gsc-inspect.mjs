// Inspects every sitemap URL via the GSC URL Inspection API and records
// index coverage state per day. Quota: 2000/day — the ~275-URL sitemap fits.
// Usage: node collectors/gsc-inspect.mjs [--limit N]
import { searchconsole } from '../lib/gsc-client.mjs';
import { openDb } from '../lib/db.mjs';
import { GSC_SITE, SITE_ORIGIN } from '../lib/config.mjs';

const limitArg = process.argv.indexOf('--limit');
const limit = limitArg > -1 ? Number(process.argv[limitArg + 1]) : Infinity;

async function sitemapUrls() {
  const res = await fetch(`${SITE_ORIGIN}/sitemap.xml`);
  if (!res.ok) throw new Error(`sitemap fetch failed: HTTP ${res.status}`);
  const xml = await res.text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (urls.length === 0) throw new Error('no <loc> entries found in sitemap');
  return urls;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const db = openDb();
const today = new Date().toISOString().slice(0, 10);
const upsert = db.prepare(
  `INSERT OR REPLACE INTO index_status
   (date, url, coverage_state, indexing_state, robots_state, last_crawl, google_canonical, user_canonical)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
);

const urls = (await sitemapUrls()).slice(0, limit);
console.log(`Inspecting ${urls.length} sitemap URLs...`);

const counts = {};
let failed = 0;
for (const [i, url] of urls.entries()) {
  try {
    const res = await searchconsole.urlInspection.index.inspect({
      requestBody: { inspectionUrl: url, siteUrl: GSC_SITE },
    });
    const r = res.data.inspectionResult?.indexStatusResult ?? {};
    upsert.run(
      today,
      url,
      r.coverageState ?? null,
      r.indexingState ?? null,
      r.robotsTxtState ?? null,
      r.lastCrawlTime ?? null,
      r.googleCanonical ?? null,
      r.userCanonical ?? null
    );
    const key = r.coverageState ?? 'UNKNOWN';
    counts[key] = (counts[key] ?? 0) + 1;
  } catch (err) {
    failed++;
    console.error(`  FAIL ${url}: ${err.message}`);
  }
  if ((i + 1) % 25 === 0) console.log(`  ...${i + 1}/${urls.length}`);
  await sleep(400); // stay well under per-minute quota
}

console.log('\nCoverage summary for', today);
for (const [state, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(n).padStart(4)}  ${state}`);
}
if (failed) console.log(`  ${failed} URLs failed inspection`);
console.log('Done.');
