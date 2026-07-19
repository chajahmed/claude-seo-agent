// Pulls Search Analytics data (rankings/clicks/impressions) into SQLite.
// First run backfills 90 days; later runs re-pull the last 7 days
// (GSC finalizes data ~2-3 days late, so recent days get refreshed).
import { webmasters } from '../lib/gsc-client.mjs';
import { openDb } from '../lib/db.mjs';
import { GSC_SITE } from '../lib/config.mjs';

const db = openDb();

function iso(d) {
  return d.toISOString().slice(0, 10);
}

const hasData = db.prepare('SELECT COUNT(*) AS n FROM site_totals').get().n > 0;
const end = new Date(Date.now() - 1 * 86400000); // yesterday (recent days are partial anyway)
const start = new Date(end.getTime() - (hasData ? 7 : 90) * 86400000);
const startDate = iso(start);
const endDate = iso(end);

console.log(`Pulling GSC data ${startDate} → ${endDate} (${hasData ? 'incremental' : 'initial 90-day backfill'})`);

async function query(body) {
  const res = await webmasters.searchanalytics.query({
    siteUrl: GSC_SITE,
    requestBody: { startDate, endDate, dataState: 'all', ...body },
  });
  return res.data.rows ?? [];
}

// 1. Daily site totals
const totals = await query({ dimensions: ['date'] });
const upsertTotal = db.prepare(
  `INSERT OR REPLACE INTO site_totals (date, clicks, impressions, ctr, position)
   VALUES (?, ?, ?, ?, ?)`
);
for (const r of totals) {
  upsertTotal.run(r.keys[0], r.clicks, r.impressions, r.ctr, r.position);
}
console.log(`site_totals: ${totals.length} days upserted`);

// 2. Per-day query+page detail (paginated)
const upsertRank = db.prepare(
  `INSERT OR REPLACE INTO rankings (date, query, page, clicks, impressions, ctr, position)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
);
let total = 0;
let startRow = 0;
const ROW_LIMIT = 25000;
for (;;) {
  const rows = await query({
    dimensions: ['date', 'query', 'page'],
    rowLimit: ROW_LIMIT,
    startRow,
  });
  const insertMany = db.transaction((batch) => {
    for (const r of batch) {
      upsertRank.run(r.keys[0], r.keys[1], r.keys[2], r.clicks, r.impressions, r.ctr, r.position);
    }
  });
  insertMany(rows);
  total += rows.length;
  if (rows.length < ROW_LIMIT) break;
  startRow += ROW_LIMIT;
}
console.log(`rankings: ${total} rows upserted`);
console.log('Done.');
