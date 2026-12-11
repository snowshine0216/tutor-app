// I/O edge for the live scripts: refuse unless ALLOW_SPEND=1 came from this command line (not from .env).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { requireSpend } from '../src/safety';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));

export const spendGate = (): void => {
  try {
    requireSpend(process.env, existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '');
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
};
