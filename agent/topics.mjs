// Builds the blog topic queue from mined questions + GSC data.
// New topics land as status='suggested'; you approve/reject on the dashboard,
// then agent/write.mjs turns approved topics into draft blog posts.
import { openDb, today } from '../lib/db.mjs';

const db = openDb();
const date = today();

const QUESTION_WORDS = /\b(how|what|why|can|does|do|is|are|should|will|which|best|vs|versus|without|free)\b/;

const rows = db.prepare('SELECT seed, text, source, extra FROM questions').all();

// Aggregate: same question text from multiple seeds/sources scores higher
const agg = new Map();
for (const r of rows) {
  if (r.text.length < 15 || r.text.length > 90) continue;
  if (!QUESTION_WORDS.test(r.text)) continue;
  const cur = agg.get(r.text) ?? { count: 0, reddit: 0, redditScore: 0 };
  cur.count++;
  if (r.source === 'reddit') {
    cur.reddit++;
    try { cur.redditScore += JSON.parse(r.extra)?.score ?? 0; } catch { /* no extra */ }
  }
  agg.set(r.text, cur);
}

// GSC overlap bonus: text matches queries we already get impressions for
const gscQueries = db.prepare(
  `SELECT query, SUM(impressions) i FROM rankings
   WHERE date >= date('now', '-28 days') GROUP BY query HAVING i >= 5`
).all();

function gscBonus(text) {
  let bonus = 0;
  for (const q of gscQueries) {
    if (text.includes(q.query) || q.query.includes(text)) bonus += Math.log10(1 + q.i) * 10;
  }
  return bonus;
}

// Skip topics already covered or queued
const existing = new Set(db.prepare('SELECT text FROM topics').all().map((t) => t.text));

const insert = db.prepare(
  `INSERT OR IGNORE INTO topics (text, score, status, created) VALUES (?, ?, 'suggested', ?)`
);
const updateScore = db.prepare(
  `UPDATE topics SET score = ? WHERE text = ? AND status = 'suggested'`
);

let added = 0;
db.transaction(() => {
  for (const [text, s] of agg) {
    const score = s.count * 10 + s.reddit * 5 + Math.min(s.redditScore, 200) / 10 + gscBonus(text);
    if (score < 15) continue;
    if (existing.has(text)) updateScore.run(score, text);
    else {
      insert.run(text, score, date);
      added++;
    }
  }
})();

const queue = db.prepare(
  `SELECT id, text, ROUND(score, 1) score, status FROM topics
   WHERE status = 'suggested' ORDER BY score DESC LIMIT 15`
).all();
console.log(`Topic queue refreshed: ${added} new suggestions.\nTop suggested topics:`);
for (const t of queue) console.log(`  [#${t.id}] ${String(t.score).padStart(6)}  ${t.text}`);
