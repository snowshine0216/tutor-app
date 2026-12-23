// Is a word a parent of a protected folder (T109 G2)? Judged against the checkouts around the working directory and
// around the target, and against what the target really holds. Reads the filesystem; never writes.
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { once, spend } from './bash-memo';
import { alternatives, chargePath, decode, glob, literal, matches } from './bash-paths';
import { resolveTarget } from './paths';

const MAX_MATCHES = 4096;
// A loop, not recursion: a path of a few thousand components would overflow the stack.
const parents = (path: string) => {
  const found = [path];
  while (dirname(found.at(-1)!) !== found.at(-1)) found.push(dirname(found.at(-1)!));
  return found;
};
const kind = (path: string) => { try { return lstatSync(path); } catch { return undefined; } };
const isLink = (path: string) => !!kind(path)?.isSymbolicLink();
// A checkout of this app: a repository root with a backend folder. Matches share their ancestors, so each is read once:
// a copy per match made the comparison below quadratic, and a hook that times out does not block.
const above = (path: string) => parents(isLink(path) ? dirname(path) : path);
const checkouts = (paths: readonly string[]) => [...new Set(paths.flatMap(above))]
  .filter(p => existsSync(join(p, '.git')) && existsSync(join(p, 'backend')));
const protectedDirs = (roots: readonly string[]) =>
  roots.map(root => join(root, 'backend', 'data')).flatMap(dir => [dir, resolveTarget(dir, '/').physical]);

const parts = (path: string) => path.split('/').filter(Boolean);
const isParentOf = (target: string, dir: string) => {
  const [t, d] = [parts(target), parts(dir)];
  return t.length < d.length && t.every((part, i) =>
    glob.test(part) ? matches(part, d[i]) : decode(part).toLowerCase() === d[i].toLowerCase());
};
// A folder or a link, wherever it leads.
const holdsOwnData = (root: string) => !!kind(join(root, 'backend', 'data'));
// Removing a link leaves what it points to, so links are never looked through: npm links node_modules/@tutor/backend.
const isHome = (path: string) => !isLink(path) && ((!!kind(join(path, 'backend'))?.isDirectory() && holdsOwnData(path)) ||
  (basename(path).toLowerCase() === 'backend' && !!kind(join(path, 'data'))));

// Only a folder or a link can hold anything below it.
const entries = (dir: string) => {
  const read = () => { try { return readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
  const all = read();
  spend(1 + all.length);
  return all.filter(e => !e.isFile()).map(e => e.name);
};
// The folder itself, or one directly below it: a folder of checkouts.
const holdsData = (path: string) => isHome(path) || (!isLink(path) && entries(path).some(name => isHome(join(path, name))));

// The files a pattern would match now. Undefined when there are too many to follow.
const globbed = (pattern: string) => parts(pattern).reduce<string[] | undefined>((dirs, part) => {
  if (!dirs) return undefined;
  spend(dirs.length * (1 + Math.ceil((dirs[0]?.length ?? 0) / 100)));
  const next = dirs.flatMap(dir => !glob.test(part) ? [join(dir, decode(part))] : entries(dir)
    .filter(name => matches(part, name)).map(name => join(dir, name)));
  return next.length <= MAX_MATCHES ? next : undefined;
}, ['/']);

// A trailing `/`, `.` or `..` reaches through a link; otherwise the link itself is what is removed or moved.
const through = (word: string) => /(^|\/)\.{0,2}$/.test(word);
const real = (path: string, follow: boolean) => (follow ? resolveTarget(path, '/').physical
  : join(resolveTarget(dirname(path), '/').physical, basename(path)));

const reaches = (full: string, follow: boolean, around: readonly string[]) => {
  const named = glob.test(full) ? globbed(full) : [decode(full)];
  if (!named) return true;
  spend(10 * named.length);
  const found = [...new Set([...named, ...named.map(path => real(path, follow))])];
  // The checkout around the working directory is protected as it stands; any other only while it holds data.
  const dirs = protectedDirs([...new Set([...around, ...checkouts(found).filter(holdsOwnData)])]);
  spend(Math.ceil(found.length * dirs.length / 100));
  return [full, ...found.map(literal)].some(t => !isLink(decode(t)) && dirs.some(dir => isParentOf(t, dir))) || found.some(holdsData);
};

const judge = (word: string, cwd: string | undefined) => {
  // With no working directory reported, or a relative one, the process's own folder is taken as the checkout.
  const here = literal(process.cwd());
  chargePath(word, cwd);
  const full = resolve(here, cwd ?? '', word);
  const around = cwd && isAbsolute(cwd) ? checkouts([decode(cwd)]) : [decode(here)];
  const follow = through(word);
  // One target is asked about once per operand and working directory.
  return once(JSON.stringify(['reaches', full, follow, around]), () => reaches(full, follow, around));
};

// A word or folder that still holds a substitution is unknown, so it is left to the data rule.
const unknown = (path: string) => /[$`]/.test(path);

export const isDataParent = (word: string, cwd?: string): boolean => {
  if (unknown(word) || (!isAbsolute(word) && unknown(cwd ?? ''))) return false;
  return alternatives(word, path => (cwd ? alternatives(cwd, base => judge(path, base)) : judge(path, undefined)));
};
