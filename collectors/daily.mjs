// Daily collection entry point (run by pm2 cron): rankings pull + full index inspection.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

for (const script of ['gsc-pull.mjs', 'gsc-inspect.mjs']) {
  console.log(`\n=== ${script} — ${new Date().toISOString()} ===`);
  const res = spawnSync(process.execPath, [join(here, script)], { stdio: 'inherit' });
  if (res.status !== 0) {
    console.error(`${script} exited with code ${res.status}`);
    process.exit(res.status ?? 1);
  }
}
