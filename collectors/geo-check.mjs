// GEO / AI-visibility checks: are AI crawlers allowed in, is llms.txt healthy,
// do key pages carry the schema AI engines cite from?
import { openDb, today } from '../lib/db.mjs';
import { SITE_ORIGIN, loadSeedsConfig } from '../lib/config.mjs';

const AI_BOTS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-Web', 'anthropic-ai',
  'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'CCBot', 'Bytespider',
  'Amazonbot', 'meta-externalagent', 'Applebot-Extended',
];

const db = openDb();
const date = today();
const upsert = db.prepare(
  'INSERT OR REPLACE INTO geo_checks (date, name, status, detail) VALUES (?, ?, ?, ?)'
);

// 1. robots.txt: per-bot allow/deny
let robots = '';
try {
  const res = await fetch(`${SITE_ORIGIN}/robots.txt`);
  const body = await res.text(); // always consume — unread bodies keep node alive
  robots = res.ok ? body : '';
  upsert.run(date, 'robots.txt', res.ok ? 'pass' : 'fail', `HTTP ${res.status}`);
} catch (err) {
  upsert.run(date, 'robots.txt', 'fail', err.message);
}

function botBlocked(bot) {
  // Parse user-agent groups; a bot is blocked if its group (or *) has "Disallow: /"
  const lines = robots.split(/\r?\n/).map((l) => l.trim());
  let currentAgents = [];
  const groups = [];
  let rules = null;
  for (const line of lines) {
    const ua = line.match(/^user-agent:\s*(.+)$/i);
    if (ua) {
      if (rules && rules.length) groups.push({ agents: currentAgents, rules }), (currentAgents = []), (rules = null);
      if (!rules) rules = [];
      currentAgents.push(ua[1].trim().toLowerCase());
      continue;
    }
    const dis = line.match(/^disallow:\s*(.*)$/i);
    if (dis && rules) rules.push(dis[1].trim());
  }
  if (rules && rules.length) groups.push({ agents: currentAgents, rules });
  const botL = bot.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a === botL));
  const applicable = specific.length ? specific : groups.filter((g) => g.agents.includes('*'));
  return applicable.some((g) => g.rules.includes('/'));
}

for (const bot of AI_BOTS) {
  const blocked = botBlocked(bot);
  upsert.run(date, `bot-access:${bot}`, blocked ? 'fail' : 'pass',
    blocked ? 'Disallowed in robots.txt — invisible to this AI engine' : 'allowed');
}

// 2. llms.txt
try {
  const res = await fetch(`${SITE_ORIGIN}/llms.txt`);
  const text = await res.text();
  if (!res.ok) upsert.run(date, 'llms.txt', 'warn', `HTTP ${res.status} — consider adding llms.txt (llmstxt.org)`);
  else {
    const lines = text.split('\n').filter((l) => l.trim()).length;
    const links = (text.match(/\]\(/g) ?? []).length;
    upsert.run(date, 'llms.txt', lines > 5 ? 'pass' : 'warn', `${lines} lines, ${links} links`);
  }
} catch (err) {
  upsert.run(date, 'llms.txt', 'fail', err.message);
}

// 3. Live fetch as GPTBot (detects WAF/Cloudflare blocks robots.txt can't show)
try {
  const res = await fetch(SITE_ORIGIN + '/', {
    headers: { 'user-agent': 'Mozilla/5.0 AppleWebKit/537.36 (compatible; GPTBot/1.2; +https://openai.com/gptbot)' },
  });
  await res.arrayBuffer(); // consume body so the process can exit
  upsert.run(date, 'live-fetch:GPTBot', res.status === 200 ? 'pass' : 'fail',
    `HTTP ${res.status}${res.status === 403 ? ' — WAF is blocking AI crawlers' : ''}`);
} catch (err) {
  upsert.run(date, 'live-fetch:GPTBot', 'fail', err.message);
}

// 4. Citability schema on key pages (from latest crawl)
const { psiPages } = loadSeedsConfig();
const crawlDate = db.prepare('SELECT MAX(date) d FROM crawl_pages').get().d;
if (crawlDate) {
  for (const path of psiPages.slice(0, 6)) {
    const p = db.prepare('SELECT schema_types FROM crawl_pages WHERE date = ? AND url = ?')
      .get(crawlDate, SITE_ORIGIN + path);
    const types = p?.schema_types ?? '';
    const hasFaq = types.includes('FAQPage');
    upsert.run(date, `schema:${path}`, hasFaq ? 'pass' : 'warn',
      types ? `types: ${types}` : 'no JSON-LD found');
  }
}

const results = db.prepare('SELECT name, status, detail FROM geo_checks WHERE date = ? ORDER BY status').all(date);
console.log(`GEO checks (${date}):`);
for (const r of results) console.log(`  ${r.status.toUpperCase().padEnd(5)} ${r.name}  ${r.detail ?? ''}`);
