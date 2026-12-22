// Tool-call targets (T107 review #10, N8). The guard classifies BOTH the logical path (lexical: cwd-relative, `.`, `..` and `//`
// removed, no symlink followed) and the physical one (symlinks resolved), and the most restrictive decision wins. A symlink chain
// that cannot be fully resolved is reported `unresolved`, and the guard denies it for write tools (rule G8):
//   - more than MAX_LINKS hops, a loop, or an unreadable link or directory;
//   - a dangling link whose target lies outside the repo root (its real destination is unknown to us).
// A dangling link whose target is inside the repo may proceed (creating a file through a link); its target is still classified.
import { lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_LINKS = 16;
const MISSING = ['ENOENT', 'ENOTDIR'];
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

export type Inspected = { logical: string; physical: string; unresolved: boolean };
type Res = { path: string; unresolved: boolean; dangling: boolean };

const isLink = (p: string): boolean => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
const target = (p: string): string | undefined => { try { return readlinkSync(p); } catch { return undefined; } };
const missing = (e: unknown): boolean => MISSING.includes((e as NodeJS.ErrnoException).code ?? '');

const followLink = (abs: string, links: number): Res => {
  const to = links < MAX_LINKS ? target(abs) : undefined;
  return to === undefined ? { path: abs, unresolved: true, dangling: true } : { ...real(resolve(dirname(abs), to), links + 1), dangling: true };
};

const viaParent = (abs: string, links: number, odd: boolean): Res => {
  const parent = dirname(abs);
  if (parent === abs) return { path: abs, unresolved: odd, dangling: false };
  const r = real(parent, links);
  return { ...r, path: join(r.path, basename(abs)), unresolved: r.unresolved || odd };
};

/** realpath of the deepest existing ancestor plus the not-yet-existing rest; a dangling symlink is followed by hand. */
const real = (abs: string, links = 0): Res => {
  try {
    return { path: realpathSync.native(abs), unresolved: false, dangling: false };
  } catch (e) {
    return isLink(abs) ? followLink(abs, links) : viaParent(abs, links, !missing(e));
  }
};

const rootsOf = (root: string): string[] => [root, real(root).path];
const inside = (p: string, root: string): boolean =>
  rootsOf(root).some((r) => { const rel = relative(r, p); return rel === '' || !(rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)); });

/** Logical and physical absolute paths; relative input is taken from `base`. `root` is the repo a dangling link may point into. */
export const inspectPath = (p: string, base: string, root = REPO_ROOT): Inspected => {
  const logical = resolve(base, p);
  const r = real(logical);
  return { logical, physical: r.path, unresolved: r.unresolved || (r.dangling && !inside(r.path, root)) };
};

/** The physical path: `.`, `..`, duplicate slashes and symlinks resolved. */
export const canonicalPath = (p: string, base: string): string => inspectPath(p, base).physical;
