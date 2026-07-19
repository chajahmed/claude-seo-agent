---
name: seo-status
description: Show the current SEO status — rankings trend, index coverage, open issues, opportunities. Use when the user asks "how is my SEO doing", "seo status", or wants a progress report.
---

# SEO Status

Give the user a concise status report from the collected data.

1. Run `npm run report` from the repo root and read its output.
2. Optionally query `data/seo.db` (SQLite) for extras:
   - `SELECT * FROM site_totals ORDER BY date DESC LIMIT 28` — clicks/impressions/position trend
   - `SELECT severity, COUNT(*) FROM issues WHERE status='open' GROUP BY 1` — open issues
   - `SELECT coverage_state, COUNT(*) FROM index_status WHERE date=(SELECT MAX(date) FROM index_status) GROUP BY 1` — index coverage
3. Summarize: traffic direction vs. last period, indexation health, top opportunity keywords (position 4–25 with impressions), open issue counts, and the single most impactful next action.
4. Point the user to the dashboard for graphs: `npm run dashboard` → http://localhost:3005.
