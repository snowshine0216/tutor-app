// The only file-system reader: candidate sources under the repository root, read as text and parsed as data.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWorld } from './world';
import type { World } from './types';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const WANTED = /^(?:(?:web|backend|shared|qa)\/.*\.(?:tsx?|yaml)|docs\/.*\.md|\.claude\/skills\/verify-tutor\/features\/.*\.md)$/;

const SKIP = new Set(['node_modules', 'dist', '.git', '.stryker-tmp', 'test-results']);
const SKIP_PATHS = new Set(['backend/data', 'qa/runs']);

// A directory walk, not `git ls-files`: inside a copied sandbox (Stryker) git sees the parent repo, ignores the folder and lists nothing.
const walk = (root: string, rel = ''): string[] =>
  readdirSync(join(root, rel), { withFileTypes: true }).flatMap((e) => {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) return SKIP.has(e.name) || SKIP_PATHS.has(p) ? [] : walk(root, p);
    return e.isFile() && WANTED.test(p) ? [p] : [];
  });

export const loadWorld = (root = ROOT): World => {
  const paths = ['web', 'backend', 'shared', 'qa', 'docs', '.claude'].filter((d) => existsSync(join(root, d))).flatMap((d) => walk(root, d)).sort();
  return buildWorld(Object.fromEntries(paths.map((p) => [p, readFileSync(join(root, p), 'utf8')])));
};
