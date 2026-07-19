// Local SEO dashboard: http://localhost:3005
// Plain node:http + SQLite — no build step, no framework.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../lib/db.mjs';
import { SITE_ORIGIN } from '../lib/config.mjs';

const PORT = Number(process.env.SEO_DASH_PORT ?? 3005);
const db = openDb();
const html = () =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'public', 'index.html'), 'utf8')
    .replace('__SITE_ORIGIN__', SITE_ORIGIN);

const q = (sql, ...params) => db.prepare(sql).all(...params);
const one = (sql, ...params) => db.prepare(sql).get(...params);

const api = {
  overview() {
    const totals = q('SELECT * FROM site_totals ORDER BY date');
    const idxDate = one('SELECT MAX(date) d FROM index_status').d;
    const coverage = idxDate
      ? q('SELECT coverage_state state, COUNT(*) n FROM index_status WHERE date = ? GROUP BY 1 ORDER BY n DESC', idxDate)
      : [];
    const issues = q(`SELECT severity, COUNT(*) n FROM issues WHERE status = 'open' GROUP BY 1`);
    const psiDate = one('SELECT MAX(date) d FROM psi').d;
    const psiAvg = psiDate ? one('SELECT ROUND(AVG(perf_score)) avg FROM psi WHERE date = ?', psiDate).avg : null;
    const backlinks = one('SELECT COUNT(*) n FROM backlinks').n;
    return { totals, coverage, idxDate, issues, psiAvg, backlinks };
  },
  rankings() {
    return {
      top: q(`SELECT query, SUM(clicks) clicks, SUM(impressions) impressions, ROUND(AVG(position),1) position
              FROM rankings WHERE date >= date('now','-28 days')
              GROUP BY query ORDER BY clicks DESC, impressions DESC LIMIT 50`),
      opportunities: q(`SELECT query, SUM(impressions) impressions, ROUND(AVG(position),1) position
              FROM rankings WHERE date >= date('now','-28 days')
              GROUP BY query HAVING position BETWEEN 4 AND 25 AND impressions >= 20
              ORDER BY impressions DESC LIMIT 30`),
      trend: q(`SELECT date, ROUND(AVG(position),1) position, SUM(clicks) clicks, SUM(impressions) impressions
              FROM rankings GROUP BY date ORDER BY date`),
      pages: q(`SELECT page, SUM(clicks) clicks, SUM(impressions) impressions, ROUND(AVG(position),1) position
              FROM rankings WHERE date >= date('now','-28 days')
              GROUP BY page ORDER BY impressions DESC LIMIT 30`),
    };
  },
  coverage() {
    return {
      history: q(`SELECT date, coverage_state state, COUNT(*) n FROM index_status GROUP BY date, state ORDER BY date`),
      latest: q(`SELECT url, coverage_state, last_crawl, google_canonical FROM index_status
                 WHERE date = (SELECT MAX(date) FROM index_status)
                 AND coverage_state NOT LIKE '%indexed%' ORDER BY url`),
    };
  },
  performance() {
    return {
      latest: q(`SELECT * FROM psi WHERE date = (SELECT MAX(date) FROM psi) ORDER BY perf_score`),
      history: q(`SELECT date, url, perf_score FROM psi ORDER BY date`),
      slowPages: q(`SELECT url, response_ms FROM crawl_pages
                    WHERE date = (SELECT MAX(date) FROM crawl_pages) AND response_ms > 1500
                    ORDER BY response_ms DESC LIMIT 20`),
    };
  },
  issues() {
    return {
      open: q(`SELECT * FROM issues WHERE status = 'open' ORDER BY priority DESC`),
      recent: q(`SELECT * FROM issues WHERE status IN ('fixed','resolved') ORDER BY last_seen DESC LIMIT 30`),
      history: q(`SELECT last_seen date, COUNT(*) n FROM issues GROUP BY last_seen ORDER BY date`),
    };
  },
  topics() {
    return {
      suggested: q(`SELECT * FROM topics WHERE status = 'suggested' ORDER BY score DESC LIMIT 50`),
      approved: q(`SELECT * FROM topics WHERE status = 'approved' ORDER BY score DESC`),
      written: q(`SELECT * FROM topics WHERE status = 'written' ORDER BY id DESC LIMIT 20`),
      questions: q(`SELECT text, source, COUNT(*) n FROM questions GROUP BY text ORDER BY n DESC, text LIMIT 100`),
    };
  },
  geo() {
    return { checks: q(`SELECT * FROM geo_checks WHERE date = (SELECT MAX(date) FROM geo_checks) ORDER BY status DESC, name`) };
  },
  backlinks() {
    return {
      count: one('SELECT COUNT(*) n FROM backlinks').n,
      list: q('SELECT * FROM backlinks ORDER BY domain_rating DESC NULLS LAST LIMIT 100'),
    };
  },
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (code, body, type = 'application/json') => {
    res.writeHead(code, { 'content-type': type });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };
  try {
    if (req.method === 'GET' && url.pathname === '/') return send(200, html(), 'text/html; charset=utf-8');
    const apiMatch = url.pathname.match(/^\/api\/([a-z]+)$/);
    if (req.method === 'GET' && apiMatch && api[apiMatch[1]]) return send(200, api[apiMatch[1]]());

    const postMatch = url.pathname.match(/^\/api\/(topics|issues)\/(\d+)$/);
    if (req.method === 'POST' && postMatch) {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { status } = JSON.parse(body || '{}');
      const allowed = postMatch[1] === 'topics'
        ? ['suggested', 'approved', 'rejected', 'written']
        : ['open', 'fixed', 'ignored', 'resolved'];
      if (!allowed.includes(status)) return send(400, { error: 'invalid status' });
      db.prepare(`UPDATE ${postMatch[1]} SET status = ? WHERE id = ?`).run(status, Number(postMatch[2]));
      return send(200, { ok: true });
    }
    send(404, { error: 'not found' });
  } catch (err) {
    console.error(err);
    send(500, { error: err.message });
  }
});

server.listen(PORT, () => console.log(`SEO dashboard → http://localhost:${PORT}`));
