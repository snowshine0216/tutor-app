import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../../evals/understand/make-pages.py', import.meta.url));

export const makePages = (out = mkdtempSync(join(tmpdir(), 'understand-pages-'))) => {
  const run = spawnSync('python3', [SCRIPT, '--out', out], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr || 'make-pages.py failed');
  return out;
};

export const pageImage = (dir: string, sheetId: string) => ({
  mime: 'image/png',
  base64: readFileSync(join(dir, `${sheetId}.png`)).toString('base64'),
});
