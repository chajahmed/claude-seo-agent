import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader (no dependency needed)
const envPath = join(ROOT, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

function required(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing required env var ${name} — copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return v;
}

export const GSC_KEY_FILE = required('GSC_KEY_FILE');
export const GSC_SITE = required('GSC_SITE');
export const SITE_ORIGIN = required('SITE_ORIGIN').replace(/\/$/, '');

if (!existsSync(GSC_KEY_FILE)) {
  console.error(`GSC key file not found at: ${GSC_KEY_FILE} — see README "Google Search Console setup".`);
  process.exit(1);
}

// Seeds/config: config/seeds.json (your copy) with fallback to the tracked example
export function loadSeedsConfig() {
  const own = join(ROOT, 'config', 'seeds.json');
  const example = join(ROOT, 'config', 'seeds.example.json');
  if (!existsSync(own)) {
    console.warn('config/seeds.json not found — using config/seeds.example.json. Copy it and customize your keywords.');
    return JSON.parse(readFileSync(example, 'utf8'));
  }
  return JSON.parse(readFileSync(own, 'utf8'));
}
