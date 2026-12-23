// G1: does a command destroy or overwrite the live data, directly or through a parent folder? (docs/SPEC-qa.md Rule 4)
import { isAbsolute } from 'node:path';
import { isDataParent } from './bash-ancestors';
import { isDataPath, literal, operands } from './bash-paths';
import { codeTargets, findDestroys, findRoots, targetsOf } from './bash-targets';
import { uncommented } from './bash-vars';
import type { Segment } from './shell';

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash']);
// A shell, or `source` / `.`, runs what it is fed: a heredoc body or a pipe (T57).
export const runsShell = (s: Segment) => SHELLS.has(s.program) || s.program === 'source' || s.program === '.';
// Programs whose heredoc body is code. Shells, `source` and `.` are read as shell before this set is asked.
export const INTERPRETERS = new Set(['python', 'python3', 'node', 'tsx', 'deno', 'bun', 'perl', 'ruby', 'sqlite3', 'psql']);
const ALWAYS_DESTROYS = new Set(['rm', 'rmdir', 'mv', 'tee', 'dd', 'truncate', 'shred', 'unlink']);
const TARGET_LAST = new Set(['cp', 'rsync', 'install', 'ln']);
const WRITE_CALLS = /\b(shutil\.rmtree|rmtree|os\.remove|os\.unlink|write_text|write_bytes)\b|\b(rm|rmdir|unlink|writeFile|appendFile|rename|copyFile|cp|truncate)(Sync)?\(/;
// `open(…, "w")`, read one `)` at a time: as one pattern, every unclosed `open(` would scan the rest of the text.
const opensForWriting = (code: string) => code.split(')').some(part => {
  const at = part.search(/\bopen\(/);
  return at >= 0 && /,\s*['"][wa+]/.test(part.slice(at + 'open('.length));
});
export const writesCode = (code: string) => WRITE_CALLS.test(code) || opensForWriting(code);
export const SQL_WRITES = /\b(DELETE\s+FROM|UPDATE\s+\w+\s+SET|DROP\s+TABLE|INSERT\s+INTO|REPLACE\s+INTO)\b/i;

export const gitParts = (args: readonly string[]) => {
  const cfg: string[] = [];
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-c') { cfg.push(args[i + 1] ?? ''); i += 2; continue; }
    i += ['-C', '--git-dir', '--work-tree', '--namespace'].includes(args[i]) ? 2 : 1;
  }
  return { cfg, sub: args[i] ?? '', rest: args.slice(i + 1) };
};
export const isMessageProgram = (s: Segment) =>
  ['echo', 'printf', 'gh'].includes(s.program) || (s.program === 'git' && ['commit', 'tag', 'notes', 'log', 'show'].includes(gitParts(s.args).sub));

// `git mv` renames a folder on disk with everything in it, tracked or not. `-C` moves where its paths are read from.
const gitMove = (s: Segment, cwd: string | undefined) => {
  if (s.program !== 'git' || gitParts(s.args).sub !== 'mv') return undefined;
  const { args } = operands(uncommented(s.raw));
  const { rest } = gitParts(args);
  const from = args.slice(0, args.length - rest.length - 1).flatMap((a, i, all) => (all[i - 1] === '-C' ? [a] : []));
  return { rest, cwd: from.reduce<string | undefined>((at, to) => (isAbsolute(to) || !at ? to : `${at}/${to}`), cwd) };
};
const movesData = (s: Segment, cwd: string | undefined) => {
  const move = gitMove(s, cwd);
  return !!move && move.rest.some(word => isDataPath(word, move.cwd));
};

const inDataDir = (cwd?: string) => isDataPath('.', cwd);
// Preserve quoted filenames. Only code and assignments contain embedded path operands.
const touchesData = (s: Segment, cwd?: string) => {
  if (inDataDir(cwd) || s.tokens.some(t => isDataPath(t, cwd))) return true;
  if (writesCode(s.raw) || SQL_WRITES.test(s.raw))
    return s.raw.split(/[\s'"=(),<>]/).some(part => isDataPath(literal(part), cwd));
  return s.tokens.some(t => t.includes('=') && isDataPath(t.slice(t.indexOf('=') + 1), cwd));
};
const targetOf = (s: Segment) => {
  const attached = s.args.find(a => /^(--target-directory=|-t.)/.test(a));
  if (attached) return attached.replace(/^(--target-directory=|-t)/, '');
  const t = s.args.findIndex((a) => a === '-t' || a === '--target-directory');
  return t >= 0 ? s.args[t + 1] ?? '' : [...s.args].reverse().find((a) => !a.startsWith('-')) ?? '';
};
// git log/show/diff --output=<file> writes the file like a redirect does (T57 C4-1).
const outputTargets = (s: Segment) => (s.program !== 'git' ? [] : s.args.flatMap((a, i) =>
  a.startsWith('--output=') ? [a.slice('--output='.length)] : a === '--output' ? [s.args[i + 1] ?? ''] : []));
export const destroysData = (s: Segment, cwd: string | undefined): boolean => {
  const paths = operands(s.raw);
  const writes = [...paths.redirects, ...outputTargets(paths)];
  if (writes.some((t) => isDataPath(t, cwd) || (inDataDir(cwd) && !isAbsolute(t)))) return true;
  if (movesData(paths, cwd)) return true;
  if (TARGET_LAST.has(s.program)) return isDataPath(targetOf(paths), cwd) || inDataDir(cwd);
  if (!touchesData(paths, cwd)) return false;
  if (ALWAYS_DESTROYS.has(s.program)) return true;
  if (s.program === 'find') return /\s-delete\b|\s-exec(dir)?\s+(rm|mv|shred|unlink|truncate)\b/.test(s.raw);
  if (s.program === 'sqlite3' && !s.args.includes('-readonly')) return true;
  return !isMessageProgram(s) && (SQL_WRITES.test(s.raw) || writesCode(s.raw));
};

const anyParent = (words: readonly string[], cwd: string | undefined) => words.some(word => isDataParent(word, cwd));
export const codeDestroysParent = (code: string, cwd: string | undefined) => anyParent(codeTargets(code).map(literal), cwd);
const movesParent = (s: Segment, cwd: string | undefined) => {
  const move = gitMove(s, cwd);
  return !!move && anyParent(targetsOf({ ...s, program: 'mv', args: move.rest }), move.cwd);
};
export const destroysParent = (s: Segment, cwd: string | undefined) => movesParent(s, cwd) ||
  anyParent(targetsOf(operands(uncommented(s.raw))), cwd) || (INTERPRETERS.has(s.program) && codeDestroysParent(s.raw, cwd));

// What a command whose values are too many to follow could still do.
export const writes = (s: Segment) => ALWAYS_DESTROYS.has(s.program) || !!gitMove(s, undefined) || TARGET_LAST.has(s.program) ||
  operands(s.raw).redirects.length > 0 || writesCode(s.raw) || (s.program === 'find' && findDestroys(s.raw));

// `find backend/data … | xargs rm` and `ls … | sh`: the data path and the destroying command sit in different segments.
const pipedIntoDestroyer = (segs: readonly (readonly Segment[])[], cwd: string | undefined) => {
  const first = segs.findIndex((views) => views.some((s) => touchesData(operands(s.raw), cwd)));
  return first >= 0 && segs.slice(first + 1).flat().some((s) =>
    (s.viaXargs && (ALWAYS_DESTROYS.has(s.program) || TARGET_LAST.has(s.program))) || runsShell(s));
};
const listed = (s: Segment) => {
  const args = operands(s.raw).args;
  if (s.program === 'find') return findRoots(args);
  const names = args.filter(a => !a.startsWith('-'));
  if (s.program === 'ls') return names.length ? names : ['.'];
  return s.program === 'echo' || s.program === 'printf' ? names : [];
};
// A parent is listed and what is listed is removed. `find` lists the files too, so any removal counts.
const removesListed = (s: Segment, fromFind: boolean) => s.viaXargs &&
  (s.program === 'mv' || (s.program === 'rm' && (fromFind || s.args.some(a => /^-\w*[rR]/.test(a)))));
// What removes a listing depends on its source only through `find`, so the last remover of each kind is found once.
const pipedFromParent = (segs: readonly (readonly Segment[])[], cwd: string | undefined) => {
  const last = [false, true].map(fromFind => segs.findLastIndex(views => views.some(s => removesListed(s, fromFind))));
  return segs.some((views, i) =>
    views.some(source => i < last[Number(source.program === 'find')]! && anyParent(listed(source), cwd)));
};
export const pipedDestroys = (segs: readonly (readonly Segment[])[], cwd: string | undefined) =>
  pipedIntoDestroyer(segs, cwd) || pipedFromParent(segs, cwd);
