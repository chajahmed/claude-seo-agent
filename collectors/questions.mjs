// Question & keyword mining from free suggest APIs (no keys, no auth):
// Google Autocomplete (question prefixes + alphabet soup), Bing, DuckDuckGo.
import { openDb, today } from '../lib/db.mjs';
import { loadSeedsConfig } from '../lib/config.mjs';

const { seeds } = loadSeedsConfig();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) claude-seo-agent/1.0';

const db = openDb();
const date = today();
const upsert = db.prepare(
  'INSERT OR REPLACE INTO questions (date, seed, text, source, extra) VALUES (?, ?, ?, ?, ?)'
);

const PREFIXES = ['how', 'what', 'why', 'can', 'does', 'is', 'best', 'vs', 'free', 'without'];
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

async function autocomplete(q) {
  try {
    const res = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&hl=en&q=${encodeURIComponent(q)}`,
      { headers: { 'user-agent': UA } }
    );
    if (!res.ok) { await res.arrayBuffer().catch(() => {}); return []; }
    const data = await res.json();
    return Array.isArray(data?.[1]) ? data[1] : [];
  } catch {
    return [];
  }
}

let acCount = 0;
for (const seed of seeds) {
  const variants = [
    seed,
    ...PREFIXES.map((p) => `${p} ${seed}`),
    ...LETTERS.map((l) => `${seed} ${l}`),
  ];
  for (const v of variants) {
    const suggestions = await autocomplete(v);
    for (const s of suggestions) {
      if (s.toLowerCase() === seed) continue;
      upsert.run(date, seed, s.toLowerCase().trim(), 'google_ac', null);
      acCount++;
    }
    await sleep(250);
  }
  console.log(`  autocomplete done: ${seed}`);
}
console.log(`google_ac: ${acCount} suggestions stored`);

// Bing + DuckDuckGo suggest: independent engines surface different questions.
async function suggest(source, urlFor, parse) {
  let n = 0;
  for (const seed of seeds) {
    for (const prefix of ['', ...PREFIXES]) {
      const term = prefix ? `${prefix} ${seed}` : seed;
      try {
        const res = await fetch(urlFor(term), { headers: { 'user-agent': UA } });
        if (!res.ok) {
          await res.arrayBuffer().catch(() => {});
          continue;
        }
        for (const s of parse(await res.json())) {
          if (s.toLowerCase() === seed) continue;
          upsert.run(date, seed, s.toLowerCase().trim(), source, null);
          n++;
        }
      } catch { /* single term failing is fine */ }
      await sleep(250);
    }
  }
  console.log(`${source}: ${n} suggestions stored`);
}

await suggest('bing_ac',
  (t) => `https://api.bing.com/osjson.aspx?query=${encodeURIComponent(t)}`,
  (d) => (Array.isArray(d?.[1]) ? d[1] : []));
await suggest('ddg_ac',
  (t) => `https://duckduckgo.com/ac/?q=${encodeURIComponent(t)}&type=list`,
  (d) => (Array.isArray(d?.[1]) ? d[1] : []));
console.log('Done.');
