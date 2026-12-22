import { lstatSync, readlinkSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_LINKS = 16;
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
declare const canonical: unique symbol;
export type CanonicalTarget = Readonly<{
  logical: string;
  physical: string;
  unresolved: boolean;
  [canonical]: true;
}>;

type Walk = { path: string; links: number; missing: boolean; unresolved: boolean; dangling: boolean };
const start: Walk = { path: '/', links: 0, missing: false, unresolved: false, dangling: false };

const linkText = (path: string) => { try { return readlinkSync(path); } catch { return undefined; } };

const expand = (state: Walk, path: string): Walk => {
  if (state.links >= MAX_LINKS) return { ...state, path, unresolved: true };
  const to = linkText(path);
  if (!to) return { ...state, path, unresolved: true };
  const next = walk({ ...state, links: state.links + 1 }, to);
  return { ...next, dangling: next.missing };
};

const step = (state: Walk, name: string): Walk => {
  if (!name || name === '.') return state;
  const path = join(state.path, name);
  if (state.unresolved) return { ...state, path };
  if (state.missing) return { ...state, path, unresolved: name === '..' };
  if (name === '..') return { ...state, path: dirname(state.path) };
  try {
    return lstatSync(path).isSymbolicLink() ? expand(state, path) : { ...state, path };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const missing = code === 'ENOENT' || code === 'ENOTDIR';
    return { ...state, path, missing, unresolved: !missing };
  }
};

const walk = (state: Walk, raw: string): Walk =>
  raw.split('/').reduce(step, isAbsolute(raw) ? { ...state, path: '/' } : state);

const absolute = (base: string) => isAbsolute(base) ? base : `${process.cwd()}/${base}`;

const outside = (path: string, root: string) => {
  const repo = walk(start, absolute(root));
  const rel = relative(repo.path, path);
  return repo.unresolved || rel === '..' || rel.startsWith('../');
};

// Preserve the original sequence even in the base and in the text of a link.
export const resolveTarget = (raw: string, base: string, root = REPO_ROOT): CanonicalTarget => {
  const origin = absolute(base);
  const target = walk(start, isAbsolute(raw) ? raw : `${origin}/${raw}`);
  const unresolved = target.unresolved || (target.dangling && outside(target.path, root));
  return { logical: resolve(base, raw), physical: target.path, unresolved } as CanonicalTarget;
};

export const inspectPath = resolveTarget;
export const canonicalPath = (raw: string, base: string): string => resolveTarget(raw, base).physical;
