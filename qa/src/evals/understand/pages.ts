// The made-up pages are drawn only for a live run (Pillow and a Chinese font). The replay never looks at a picture.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../../evals/understand/make-pages.py', import.meta.url));

export type PageImage = (sheetId: string) => { mime: string; base64: string };

export const makePagesWith = (scriptPath: string, prefix: string, ...flags: string[]): string => {
  const out = mkdtempSync(join(tmpdir(), prefix));
  const run = spawnSync('python3', [scriptPath, '--out', out, ...flags], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr || `${scriptPath} failed`);
  return out;
};

export const makePages = (...flags: string[]): string => makePagesWith(SCRIPT, 'understand-pages-', ...flags);

export const drawnPagesFrom = (scriptPath: string, prefix: string): PageImage => {
  const dir = makePagesWith(scriptPath, prefix);
  return (sheetId) => ({ mime: 'image/png', base64: readFileSync(join(dir, `${sheetId}.png`)).toString('base64') });
};

export const drawnPages = (): PageImage => drawnPagesFrom(SCRIPT, 'understand-pages-');

export const noPicture: PageImage = (sheetId) => ({ mime: 'image/png', base64: Buffer.from(sheetId).toString('base64') });
