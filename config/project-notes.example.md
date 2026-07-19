# Project notes for the Claude fixer & writer

Copy this file to `config/project-notes.md` and describe your website repo.
Everything here is injected into the prompt when Claude fixes issues or writes
blog posts — the more specific, the better the results.

Example (Next.js App Router site):

- Framework: Next.js 15 App Router + Tailwind. Build with `npm run build`.
- Page metadata is generated via `generatePageMetadata()` in `lib/metadata.ts`.
- Localized pages live under `app/[locale]/...` — edit those, not the bare `app/<page>` copies.
- Blog posts live in `app/blog/<slug>/page.tsx`; each post is also listed in `app/blog/page.tsx` and `app/sitemap.ts`.
- JSON-LD is rendered with the `<JsonLd>` component in `components/json-ld.tsx`.
- Do not touch anything under `app/dashboard` or `app/api`.
