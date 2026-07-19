// Weekly deep pipeline (pm2 cron, Mondays 07:00): crawl → PSI → questions →
// GEO → backlinks import → audit → topic queue refresh.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const steps = [
  ['collectors', 'crawl.mjs'],
  ['collectors', 'psi.mjs'],
  ['collectors', 'questions.mjs'],
  ['collectors', 'geo-check.mjs'],
  ['collectors', 'backlinks-import.mjs'],
  ['agent', 'audit.mjs'],
  ['agent', 'topics.mjs'],
];

let failures = 0;
for (const [dir, script] of steps) {
  console.log(`\n=== ${dir}/${script} — ${new Date().toISOString()} ===`);
  const res = spawnSync(process.execPath, [join(root, dir, script)], { stdio: 'inherit' });
  if (res.status !== 0) {
    console.error(`${script} exited with code ${res.status} — continuing with remaining steps`);
    failures++;
  }
}
console.log(`\nWeekly pipeline done. ${failures} step(s) failed.`);
process.exit(failures ? 1 : 0);
