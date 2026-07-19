# Claude SEO Agent

> A free, local, autonomous SEO agent for your website. Google Search Console analytics, full-site technical audits, AI-visibility (GEO) checks, keyword & question mining, a live dashboard — and **Claude Code as the brain** that fixes issues in your codebase and writes SEO content.

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org)
[![Powered by Claude Code](https://img.shields.io/badge/powered%20by-Claude%20Code-orange)](https://claude.com/claude-code)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-blue.svg)](#contributing)

**$0/month.** Every data source is a free API (Search Console, PageSpeed Insights, autocomplete endpoints, IndexNow, Ahrefs Webmaster Tools free tier). No SaaS subscription, no data leaves your machine — everything lives in a local SQLite database.

---

## What it does

| You asked | The agent does |
|---|---|
| *Where do I rank?* | Pulls daily rankings per query/page from Search Console; graphs trends over time |
| *Why aren't my pages indexed?* | Runs every sitemap URL through Google's URL Inspection API and records the exact coverage verdict daily |
| *What's broken on my site?* | Crawls your whole sitemap: titles, metas, canonicals, hreflang, H1s, thin content, broken links, schema, redirects, `noindex`-in-sitemap traps |
| *Is my site fast?* | Lighthouse + real-user Core Web Vitals (CrUX) for your key pages |
| *Do AI tools recommend me?* | GEO checks: per-AI-crawler robots.txt access, WAF blocks, `llms.txt` health, FAQ schema citability |
| *What should I write about?* | Mines questions people actually ask from Google/Bing/DuckDuckGo autocomplete; ranks them into a topic queue |
| *Who fixes it?* | **Claude Code** — `npm run fix` hands the top issue to Claude, which edits your repo, verifies the build, and reports back |
| *Who writes it?* | **Claude Code** — approve a topic on the dashboard, run `npm run write`, review the draft PR-style |
| *Backlinks?* | Imports Ahrefs Webmaster Tools exports (free for your own site); tracks new/lost links |
| *Show me everything* | Local dashboard on `http://localhost:3005` — 8 tabs of charts and tables, with approve/reject buttons |

## Architecture

```mermaid
flowchart LR
    subgraph Collectors [Collectors — free APIs, no LLM]
        GSC[Search Console<br/>rankings + indexation]
        CRAWL[Site crawler]
        PSI[PageSpeed / CrUX]
        Q[Question mining<br/>Google · Bing · DDG]
        GEO[GEO / AI-bot checks]
        BL[Backlinks import]
    end
    DB[(SQLite<br/>data/seo.db)]
    AUDIT[Rule-based audit engine<br/>priority = severity × impressions]
    DASH[Dashboard<br/>localhost:3005]
    CLAUDE[Claude Code CLI<br/>fixer · writer]
    REPO[Your website repo]

    Collectors --> DB
    DB --> AUDIT --> DB
    DB --> DASH
    DASH -- approve topics / pick issues --> CLAUDE
    CLAUDE -- edits + builds --> REPO
```

The design principle: **collectors are dumb and free** (plain Node scripts, no tokens spent), and **Claude is only invoked where reasoning matters** — diagnosing, fixing code, and writing content.

---

## Quick start

```bash
git clone https://github.com/chajahmed/claude-seo-agent.git
cd claude-seo-agent
npm install

cp .env.example .env                              # fill in (see setup below)
cp config/seeds.example.json config/seeds.json    # your keywords & key pages

npm run collect        # first pull: 90 days of rankings + index check
npm run collect:crawl  # crawl your sitemap
npm run audit          # find issues + build topic queue
npm run dashboard      # → http://localhost:3005
```

### Prerequisites

- **Node.js 20+**
- **A Google Search Console property** for your site (you almost certainly have one)
- **[Claude Code](https://claude.com/claude-code)** (`npm install -g @anthropic-ai/claude-code`) — optional but it's the whole "agent" part: auto-fixing and content writing

---

## Setup

### 1. Google Search Console API (required, ~5 minutes, free)

The agent reads your rankings and indexation through a *service account* — a robot Google account that can only read your Search Console data.

1. Go to [Google Cloud Console](https://console.cloud.google.com/) → create a project (or reuse any existing one).
2. **APIs & Services → Library** → search **"Google Search Console API"** → **Enable**.
3. **APIs & Services → Credentials → Create Credentials → Service account.** Name it anything (e.g. `seo-agent`). Skip the optional role screens.
4. Open the new service account → **Keys → Add key → Create new key → JSON.** A `.json` key file downloads — save it somewhere safe **outside this repo** and put its absolute path in `.env` as `GSC_KEY_FILE`.
5. Copy the service account's email (looks like `seo-agent@your-project.iam.gserviceaccount.com`).
6. Go to [Search Console](https://search.google.com/search-console) → your property → **Settings → Users and permissions → Add user** → paste the service account email → permission **Full**.
7. Set `GSC_SITE` in `.env`:
   - Domain property → `sc-domain:example.com`
   - URL-prefix property → `https://example.com/` (exactly as shown in Search Console)

Verify it works:

```bash
npm run collect:rankings   # should print "site_totals: 91 days upserted"
```

### 2. Your keywords (required)

Edit `config/seeds.json`:

- `seeds` — 5–10 keywords that define your niche (used for question mining and topic scoring)
- `psiPages` — the handful of page paths that matter most (tested by PageSpeed + schema checks)
- `locales` — URL prefixes of localized pages, e.g. `["es","fr"]` (empty array if single-language)

### 3. PageSpeed Insights key (optional, free)

Keyless PSI gets rate-limited almost immediately. In the same Google Cloud project: enable **"PageSpeed Insights API"**, create an **API key** (Credentials → Create Credentials → API key), and set `PSI_API_KEY` in `.env`.

### 4. Claude Code — the fixer & writer (optional, recommended)

This is what turns a reporting tool into an agent.

1. Install Claude Code: `npm install -g @anthropic-ai/claude-code` and log in (`claude`).
2. Set `TARGET_REPO` in `.env` to your website's code repo, and `BUILD_CMD` if it isn't `npm run build`.
3. **Strongly recommended:** `cp config/project-notes.example.md config/project-notes.md` and describe your repo (framework, where metadata lives, files not to touch). This context is injected into every fix/write prompt and dramatically improves results.

Then:

```bash
npm run fix                 # Claude fixes the highest-priority issue, runs your build
npm run fix -- --id 12      # fix a specific issue from the dashboard
npm run fix -- --count 3    # top 3 issues, one session each
npm run write               # Claude drafts a blog post for the top approved topic
```

Claude runs with `--permission-mode acceptEdits` inside your repo: it can edit files and run the build, but you review and commit — nothing is pushed or deployed automatically.

**Claude Code skills included:** this repo ships `.claude/skills/` with `seo-audit`, `seo-fix`, `seo-write`, and `seo-status`. Open Claude Code *in this repo* and type `/seo-audit` or ask "how is my SEO doing" — Claude picks up the skills automatically.

### 5. Backlinks via Ahrefs Webmaster Tools (optional, free)

[Ahrefs Webmaster Tools](https://ahrefs.com/webmaster-tools) is free for sites you own (verification is instant if you already have Search Console). Export your backlinks CSV, drop it into `data/imports/`, and run `npm run collect:backlinks`. Bing/Semrush export formats also work.

### 6. IndexNow — instant indexing pings (optional, free)

1. Generate a key: `node -e "console.log(crypto.randomUUID().replace(/-/g,''))"` → put it in `.env` as `INDEXNOW_KEY`.
2. Create a plain-text file containing exactly that key, deploy it at `https://your-site/<key>.txt` (e.g. drop it in your `public/` folder).
3. `npm run indexnow` — submits every sitemap URL to Bing/Yandex/Seznam instantly. Run it after each deploy.

---

## Scheduling (set-and-forget)

The included `ecosystem.config.cjs` runs everything on [pm2](https://pm2.keymetrics.io/) (works on Windows, macOS, Linux):

```bash
npm install -g pm2
pm2 start ecosystem.config.cjs   # daily collect 06:00 · weekly deep audit Mon 07:00 · dashboard always-on
pm2 save                         # survive reboots (see pm2 startup docs for your OS)
```

Prefer plain cron?

```cron
0 6 * * *  cd /path/to/claude-seo-agent && npm run collect
0 7 * * 1  cd /path/to/claude-seo-agent && npm run weekly
```

## All commands

| Command | What it does |
|---|---|
| `npm run collect` | Daily: rankings pull + full sitemap index inspection |
| `npm run weekly` | Weekly: crawl → PSI → questions → GEO → backlinks → audit → topics |
| `npm run audit` | Re-run the rule engine + refresh topic queue (no network) |
| `npm run fix [-- --id N]` | Claude fixes an issue in your repo |
| `npm run write [-- --id N]` | Claude writes an approved blog topic |
| `npm run dashboard` | Dashboard at http://localhost:3005 |
| `npm run report` | Terminal snapshot: trends, top queries, opportunities |
| `npm run indexnow` | Ping IndexNow with all sitemap URLs |
| `npm run collect:crawl` / `:psi` / `:questions` / `:geo` / `:backlinks` / `:rankings` / `:index` | Run any collector individually |

## The audit rules

The rule engine (in `agent/audit.mjs`, no LLM) detects: non-200 sitemap URLs · sitemap redirects · `noindex` pages in the sitemap · missing/duplicate/overlong titles · missing/duplicate meta descriptions · missing or mismatched canonicals · missing/multiple H1 · thin content · localized pages without hreflang · images without alt · pages without JSON-LD · slow responses · broken internal links · pages Google reports as not indexed · Lighthouse scores < 60 · LCP > 2.5s · INP > 200ms.

Each issue is prioritized by **severity × log(impressions of the affected page)** — so a broken canonical on your traffic page outranks a missing alt on a legal page. Issues auto-resolve when a later audit no longer detects them, and auto-reopen if they come back.

## FAQ / Troubleshooting

**"Missing required env var…"** — copy `.env.example` to `.env` and fill in the three required values.

**`collect:rankings` returns 403** — the service account email wasn't added as a user on the Search Console property, or the Search Console API isn't enabled in your Cloud project.

**`GSC_SITE` format** — domain properties use `sc-domain:example.com` (no protocol); URL-prefix properties use the full URL with trailing slash. Get it wrong and the API returns an empty site list / 403.

**PSI returns 429** — expected without a key; set `PSI_API_KEY` (free).

**URL Inspection quota** — Google allows 2,000 inspections/day per property. Sites with bigger sitemaps: the daily run covers the first 2,000; shard with `--limit`.

**Dashboard is empty** — data appears after your first `npm run collect` and `npm run collect:crawl`. Rankings trends need a few days of history to be interesting.

**A collector never exits** — make sure you're on the latest version; historical bug: an unconsumed `fetch` response body keeps Node alive. All collectors now consume or cancel every response.

**Is my data sent anywhere?** — No. Everything is stored in `data/seo.db` locally. The only outbound calls are to the free APIs listed above, and to Anthropic when *you* run `fix`/`write`.

## Contributing

PRs welcome. Good first contributions: new audit rules, more free data sources, dashboard improvements, fixes for edge-case sitemaps. Keep the principles: **free APIs only**, **no framework bloat**, **collectors stay LLM-free**.

## License

[MIT](LICENSE) — do whatever you want, no warranty.

---

*Built with [Claude Code](https://claude.com/claude-code). If this saved you a SaaS subscription, star the repo so others find it.*
