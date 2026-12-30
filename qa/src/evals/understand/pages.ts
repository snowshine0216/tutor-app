// The made-up pages are drawn only for a live run (Pillow and a Chinese font). The replay never looks at a picture.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../../evals/understand/make-pages.py', import.meta.url));

export type PageImage = (sheetId: string) => { mime: string; base64: string };

export const makePages = (...flags: string[]): string => {
  const out = mkdtempSync(join(tmpdir(), 'understand-pages-'));
  const run = spawnSync('python3', [SCRIPT, '--out', out, ...flags], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr || 'make-pages.py failed');
  return out;
};

export const drawnPages = (): PageImage => {
  const dir = makePages();
  return (sheetId) => ({ mime: 'image/png', base64: readFileSync(join(dir, `${sheetId}.png`)).toString('base64') });
};

export const noPicture: PageImage = (sheetId) => ({ mime: 'image/png', base64: Buffer.from(sheetId).toString('base64') });
