// npm run context -- <path>... [--hint <text>]... [--json]
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWorld } from './load';
import { renderBrief } from './render';
import { resolveContext } from './resolve';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export const parseArgs = (argv: readonly string[]) => argv.reduce<{ targets: string[]; hints: string[]; json: boolean; hint: boolean }>(
  (s, a) => {
    if (a === '--json') return { ...s, json: true };
    if (a === '--hint') return { ...s, hint: true };
    return s.hint ? { ...s, hints: [...s.hints, a], hint: false } : { ...s, targets: [...s.targets, relative(ROOT, resolve(a))] };
  }, { targets: [], hints: [], json: false, hint: false });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { targets, hints, json } = parseArgs(process.argv.slice(2));
  const brief = resolveContext({ targets, hints }, loadWorld());
  console.log(json ? JSON.stringify(brief, null, 2) : renderBrief(brief));
}
