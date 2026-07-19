// Writer: turns approved topics from the dashboard queue into draft blog posts.
// Claude Code writes directly into your website repo following its existing conventions.
// Requires TARGET_REPO in .env and the `claude` CLI.
// Usage: npm run write             → highest-scored approved topic
//        npm run write -- --id 5   → specific topic
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, today } from '../lib/db.mjs';
import { ROOT } from '../lib/config.mjs';

const REPO = process.env.TARGET_REPO;
if (!REPO || !existsSync(REPO)) {
  console.error('TARGET_REPO missing in .env (or path does not exist) — set it to your website repo to enable the writer.');
  process.exit(1);
}
const BUILD_CMD = process.env.BUILD_CMD ?? 'npm run build';

const notesPath = join(ROOT, 'config', 'project-notes.md');
const notes = existsSync(notesPath) ? readFileSync(notesPath, 'utf8') : '';

const idIdx = process.argv.indexOf('--id');
const db = openDb();
const topic = idIdx > -1
  ? db.prepare(`SELECT * FROM topics WHERE id = ?`).get(Number(process.argv[idIdx + 1]))
  : db.prepare(`SELECT * FROM topics WHERE status = 'approved' ORDER BY score DESC LIMIT 1`).get();

if (!topic) {
  console.log('No approved topics in the queue. Approve one on the dashboard (Topics tab) first.');
  process.exit(0);
}

console.log(`Writing blog post for topic #${topic.id}: "${topic.text}"`);

const prompt = `Write a new SEO-optimized blog post for this website targeting this search topic:

TOPIC: "${topic.text}"
${notes ? `\nPROJECT NOTES (repo-specific context — follow these):\n${notes}\n` : ''}
Requirements:
- Find where blog content lives in this repo and study 1-2 existing posts first; follow the exact same file structure, components, metadata pattern, and structured-data conventions used there. Add Article + BreadcrumbList JSON-LD, plus FAQPage with 4-6 real questions, if the repo supports it.
- 1200-1800 words, genuinely useful, written for humans; natural keyword usage, no stuffing.
- Structure for AI citability: clear H2/H3 questions, direct answers in the first sentence under each heading, a short summary/key-takeaways block near the top.
- Register the post wherever the repo lists posts (blog index, sitemap, etc.).
- Include 2-3 internal links to relevant existing pages.
- Do NOT use third-party trademarked brand names in the title or headings — use generic phrasing.
- After creating the post, run "${BUILD_CMD}" and make sure it succeeds.
- Finish with a summary: the new URL slug, title, and files touched.`;

const res = spawnSync('claude', ['-p', prompt, '--permission-mode', 'acceptEdits'], {
  cwd: REPO,
  stdio: 'inherit',
  shell: true,
  timeout: 30 * 60 * 1000,
});

if (res.status === 0) {
  db.prepare(`UPDATE topics SET status = 'written', note = ? WHERE id = ?`)
    .run(`written ${today()}`, topic.id);
  console.log(`Topic #${topic.id} marked written. Review the draft in your repo, then commit/deploy.`);
} else {
  console.error(`Claude exited with code ${res.status} — topic left approved.`);
}
