// Pings IndexNow (Bing/Yandex/Seznam instant indexing) with all sitemap URLs.
// Setup: put a random key in .env as INDEXNOW_KEY, serve a plain-text file
// containing exactly that key at https://your-site/<key>.txt, then run this.
import { openDb, today } from '../lib/db.mjs';
import { SITE_ORIGIN } from '../lib/config.mjs';

const key = process.env.INDEXNOW_KEY;
if (!key) {
  console.error('INDEXNOW_KEY missing in .env — generate one with: node -e "console.log(crypto.randomUUID().replace(/-/g,\'\'))"');
  process.exit(1);
}
const host = new URL(SITE_ORIGIN).host;

const keyCheck = await fetch(`${SITE_ORIGIN}/${key}.txt`);
const keyBody = (await keyCheck.text()).trim();
if (!keyCheck.ok || keyBody !== key) {
  console.error(`Key file not live at ${SITE_ORIGIN}/${key}.txt — create a text file containing exactly the key and deploy it to your site's public root first.`);
  process.exit(1);
}

const res = await fetch(`${SITE_ORIGIN}/sitemap.xml`);
const xml = await res.text();
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

const submit = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key, keyLocation: `${SITE_ORIGIN}/${key}.txt`, urlList: urls }),
});
await submit.arrayBuffer().catch(() => {}); // consume body so the process can exit
console.log(`IndexNow: submitted ${urls.length} URLs — HTTP ${submit.status} ${submit.status === 200 || submit.status === 202 ? '(accepted)' : ''}`);

const db = openDb();
db.prepare('INSERT OR REPLACE INTO geo_checks (date, name, status, detail) VALUES (?, ?, ?, ?)')
  .run(today(), 'indexnow-submit', submit.status < 300 ? 'pass' : 'fail', `${urls.length} URLs, HTTP ${submit.status}`);
