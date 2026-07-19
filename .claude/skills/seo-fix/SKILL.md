---
name: seo-fix
description: Fix a detected SEO issue in the target website repo. Use when the user asks to fix an SEO issue, fix issue #N, or fix the top issues from the audit.
---

# SEO Fix

Fix one or more issues from the audit's issue list, editing the website repo directly.

1. Read `data/issues-latest.json` to see the open issues. If it's missing or stale, run `npm run audit` first.
2. Confirm which issue(s) to fix: the user's requested `#N`, or the highest-priority open issue if unspecified.
3. Read `config/project-notes.md` if it exists — it contains repo-specific conventions you must follow.
4. Open the target repo (the `TARGET_REPO` path in `.env`) and fix ONLY the selected issue. Surgical changes; match existing code style; no unrelated refactoring.
5. Run the build command (`BUILD_CMD` in `.env`, default `npm run build`) inside the target repo and make sure it succeeds.
6. Report exactly what changed and in which files, then remind the user to review, commit, and deploy.

Never mark an issue fixed if the build fails.
