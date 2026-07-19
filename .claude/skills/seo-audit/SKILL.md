---
name: seo-audit
description: Run a full SEO audit of the configured site (crawl + rules) and summarize the top issues with recommended fixes. Use when the user asks to audit the site, check SEO health, or asks "what's wrong with my SEO".
---

# SEO Audit

Run the audit pipeline and interpret the results for the user.

1. If there is no crawl from today, run `npm run collect:crawl` first (from the repo root).
2. Run `npm run audit`.
3. Read `data/issues-latest.json`.
4. Summarize for the user:
   - Total open issues by severity (critical / high / medium / low).
   - The top 10 by priority, each with a one-line explanation of *why it matters* and *how to fix it*.
   - Which issues are quick wins vs. structural work.
5. Remind the user they can fix the top issue with `npm run fix` or a specific one with `npm run fix -- --id N`, and view everything on the dashboard (`npm run dashboard` → http://localhost:3005).

Do not fix anything in this skill — audit and explain only.
