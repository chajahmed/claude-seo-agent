---
name: seo-write
description: Write an SEO-optimized blog post for the target website from the topic queue or a given topic. Use when the user asks to write a blog post, article, or content for a keyword/topic.
---

# SEO Write

Draft a blog post in the target website repo, following its existing conventions.

1. Determine the topic: the user's explicit topic, or the highest-scored `approved` topic in the database (`data/seo.db`, table `topics`) — query it with `node -e` and better-sqlite3, or ask the user.
2. Read `config/project-notes.md` if it exists for repo-specific conventions.
3. In the target repo (`TARGET_REPO` in `.env`): find where blog content lives, study 1–2 existing posts, and match their file structure, metadata, and structured-data patterns exactly.
4. Write 1200–1800 words, genuinely useful, human-first. Structure for AI citability: H2/H3 questions with direct answers in the first sentence, key-takeaways block near the top, FAQPage JSON-LD with 4–6 real questions if the repo supports it.
5. Register the post wherever the repo lists posts (blog index, sitemap). Add 2–3 internal links.
6. Never use third-party trademarked brand names in the title or headings.
7. Run the build (`BUILD_CMD`, default `npm run build`) and make sure it succeeds.
8. Report the new slug, title, and files touched. The user reviews, commits, and deploys.
