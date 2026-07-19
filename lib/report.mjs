// Quick terminal snapshot of collected data: trends, top queries, movers, coverage.
import { openDb } from './db.mjs';

const db = openDb();

const totals = db
  .prepare('SELECT * FROM site_totals ORDER BY date DESC LIMIT 14')
  .all()
  .reverse();
console.log('== Daily totals (last 14 days) ==');
for (const t of totals) {
  console.log(
    `${t.date}  clicks ${String(t.clicks).padStart(4)}  impr ${String(t.impressions).padStart(6)}  pos ${t.position.toFixed(1)}`
  );
}

console.log('\n== Top queries (last 28 days) ==');
const top = db
  .prepare(
    `SELECT query, SUM(clicks) c, SUM(impressions) i, AVG(position) p
     FROM rankings WHERE date >= date('now', '-28 days')
     GROUP BY query ORDER BY c DESC, i DESC LIMIT 20`
  )
  .all();
for (const q of top) {
  console.log(`  pos ${q.p.toFixed(1).padStart(5)}  clicks ${String(q.c).padStart(4)}  impr ${String(q.i).padStart(6)}  ${q.query}`);
}

console.log('\n== Opportunity keywords (position 5-20, impressions > 50, last 28 days) ==');
const opps = db
  .prepare(
    `SELECT query, SUM(impressions) i, AVG(position) p, SUM(clicks) c
     FROM rankings WHERE date >= date('now', '-28 days')
     GROUP BY query HAVING p BETWEEN 5 AND 20 AND i > 50
     ORDER BY i DESC LIMIT 20`
  )
  .all();
for (const q of opps) {
  console.log(`  pos ${q.p.toFixed(1).padStart(5)}  impr ${String(q.i).padStart(6)}  ${q.query}`);
}

const latest = db.prepare('SELECT MAX(date) d FROM index_status').get().d;
if (latest) {
  console.log(`\n== Index coverage (${latest}) ==`);
  const cov = db
    .prepare(
      `SELECT coverage_state, COUNT(*) n FROM index_status WHERE date = ?
       GROUP BY coverage_state ORDER BY n DESC`
    )
    .all(latest);
  for (const c of cov) console.log(`  ${String(c.n).padStart(4)}  ${c.coverage_state}`);
}
