// Imports backlink CSV exports dropped into data/imports/.
// Works with Ahrefs Webmaster Tools (free for your own verified site) exports;
// tolerant column matching so Bing/Semrush exports also work.
import { readdirSync, readFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, today } from '../lib/db.mjs';
import { ROOT } from '../lib/config.mjs';

const importDir = join(ROOT, 'data', 'imports');
if (!existsSync(importDir)) mkdirSync(importDir, { recursive: true });
const doneDir = join(importDir, 'processed');
if (!existsSync(doneDir)) mkdirSync(doneDir);

const files = readdirSync(importDir).filter((f) => f.toLowerCase().endsWith('.csv'));
if (files.length === 0) {
  console.log(`No CSV files in ${importDir} — export backlinks from Ahrefs Webmaster Tools and drop them there.`);
  process.exit(0);
}

// Minimal CSV parser handling quoted fields
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') inQ = false;
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') row.push(field), (field = '');
    else if (c === '\n' || c === '\r') {
      if (field || row.length) row.push(field), rows.push(row), (row = []), (field = '');
      if (c === '\r' && text[i + 1] === '\n') i++;
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  return rows;
}

const db = openDb();
const date = today();
const upsert = db.prepare(`
  INSERT INTO backlinks (source_url, target_url, anchor, domain_rating, first_seen, last_seen)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(source_url) DO UPDATE SET
    target_url = excluded.target_url, anchor = excluded.anchor,
    domain_rating = COALESCE(excluded.domain_rating, backlinks.domain_rating),
    last_seen = excluded.last_seen
`);

const findCol = (header, ...needles) =>
  header.findIndex((h) => needles.some((n) => h.toLowerCase().includes(n)));

for (const file of files) {
  const raw = readFileSync(join(importDir, file), 'utf8').replace(/^﻿/, '');
  const rows = parseCsv(raw);
  const header = rows[0] ?? [];
  const src = findCol(header, 'referring page url', 'source url', 'source_url', 'url from');
  const tgt = findCol(header, 'target url', 'target_url', 'url to', 'link url');
  const anc = findCol(header, 'anchor');
  const dr = findCol(header, 'domain rating', 'dr', 'domain authority');
  if (src === -1) {
    console.error(`  SKIP ${file}: could not find a source-URL column in header: ${header.join(' | ')}`);
    continue;
  }
  let n = 0;
  db.transaction(() => {
    for (const r of rows.slice(1)) {
      if (!r[src]) continue;
      upsert.run(r[src], tgt > -1 ? r[tgt] : null, anc > -1 ? r[anc] : null,
        dr > -1 && r[dr] !== '' ? Number(r[dr]) : null, date, date);
      n++;
    }
  })();
  renameSync(join(importDir, file), join(doneDir, `${date}-${file}`));
  console.log(`  ${file}: ${n} backlinks imported`);
}

const total = db.prepare('SELECT COUNT(*) n FROM backlinks').get().n;
console.log(`Total backlinks tracked: ${total}`);
