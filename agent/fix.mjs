// Fixer: hands the top open issue (or --id N, or --count N) to Claude Code,
// which edits your website repo directly and verifies the build.
// Requires TARGET_REPO in .env (path to your website's code) and the `claude` CLI.
// Usage: npm run fix            → highest-priority open issue
//        npm run fix -- --id 12 → specific issue
//        npm run fix -- --count 3 → top 3, one Claude session each
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, today } from '../lib/db.mjs';
import { ROOT } from '../lib/config.mjs';

const REPO = process.env.TARGET_REPO;
if (!REPO || !existsSync(REPO)) {
  console.error('TARGET_REPO missing in .env (or path does not exist) — set it to your website repo to enable auto-fixing.');
  process.exit(1);
}
const BUILD_CMD = process.env.BUILD_CMD ?? 'npm run build';

// Optional: config/project-notes.md — tell Claude about your repo's quirks
// (framework, where metadata lives, gotchas). Highly recommended.
const notesPath = join(ROOT, 'config', 'project-notes.md');
const notes = existsSync(notesPath) ? readFileSync(notesPath, 'utf8') : '';

const argv = process.argv;
const argOf = (flag) => {
  const i = argv.indexOf(flag);
  return i > -1 ? argv[i + 1] : null;
};

const db = openDb();
const id = argOf('--id');
const count = Number(argOf('--count') ?? 1);
const issues = id
  ? db.prepare(`SELECT * FROM issues WHERE id = ?`).all(Number(id))
  : db.prepare(`SELECT * FROM issues WHERE status = 'open' ORDER BY priority DESC LIMIT ?`).all(count);

if (issues.length === 0) {
  console.log('No matching open issues. Run npm run audit first, or check --id.');
  process.exit(0);
}

for (const issue of issues) {
  console.log(`\n=== Fixing issue #${issue.id}: ${issue.title} ===`);
  const prompt = `You are fixing one specific SEO issue in this website's codebase.

ISSUE #${issue.id} [${issue.severity}] category: ${issue.category}
Affected URL: ${issue.url}
Problem: ${issue.title}
${issue.detail ? `Detail: ${issue.detail}` : ''}
${notes ? `\nPROJECT NOTES (repo-specific context — follow these):\n${notes}\n` : ''}
Rules:
- Fix ONLY this issue. Surgical changes; do not refactor or touch unrelated code.
- Explore the repo first to find where the affected page/template/metadata lives.
- After making the change, run "${BUILD_CMD}" and make sure it succeeds. If the build fails, fix the errors.
- Finish with a one-paragraph summary of exactly what you changed and in which files.`;

  const res = spawnSync('claude', ['-p', prompt, '--permission-mode', 'acceptEdits'], {
    cwd: REPO,
    stdio: 'inherit',
    shell: true,
    timeout: 20 * 60 * 1000,
  });

  if (res.status === 0) {
    db.prepare(`UPDATE issues SET status = 'fixed', fix_note = ? WHERE id = ?`)
      .run(`fixed by claude on ${today()}`, issue.id);
    console.log(`Issue #${issue.id} marked fixed. (Next audit auto-verifies: it reopens if still detected.)`);
  } else {
    console.error(`Claude exited with code ${res.status} — issue #${issue.id} left open.`);
  }
}
