// Pure: which words of one command get removed or moved along with everything below them (T109 G2).
import { parseSegment, shortFlag, tokenize, type Segment } from './shell';
import { unwrap } from './shell-wrappers';

const RECURSIVE = (a: string) => shortFlag(a, /[rR]/) || (a.length > 3 && '--recursive'.startsWith(a));
const operandsOf = (args: readonly string[]) => {
  const end = args.indexOf('--');
  const head = end < 0 ? args : args.slice(0, end);
  return [...head.filter(a => !a.startsWith('-')), ...(end < 0 ? [] : args.slice(end + 1))];
};
const rmTargets = (args: readonly string[]) => {
  const end = args.indexOf('--');
  return (end < 0 ? args : args.slice(0, end)).some(RECURSIVE) ? operandsOf(args) : [];
};
const mvTargets = (args: readonly string[]) => {
  const t = args.findIndex(a => a === '-t' || a === '--target-directory');
  if (t >= 0) return operandsOf(args.filter((_, i) => i !== t && i !== t + 1));
  const all = operandsOf(args);
  // `mv backend{,.bak}` is one word that names both the source and the destination.
  const sourceToo = args.some(a => /^(--target-directory=|-t.)/.test(a)) || all.at(-1)?.includes('{');
  return sourceToo ? all : all.slice(0, -1);
};
// --delete empties the destination; --remove-source-files empties the sources.
const RSYNC_VALUE = new Set([
  '--exclude', '--include', '--filter', '--exclude-from', '--include-from', '-f', '-e', '--rsh',
  '--log-file', '--log-file-format', '--out-format', '--timeout', '--contimeout', '--bwlimit',
]);
const rsyncTargets = (args: readonly string[]) => {
  const paths = operandsOf(args.filter((_, i) => !RSYNC_VALUE.has(args[i - 1] ?? '')));
  return [
    // rsync writes through a link given as the destination, so it is read as the folder behind it.
    ...(args.some(a => a.startsWith('--del')) ? paths.slice(-1).map(d => `${d}/`) : []),
    ...(args.includes('--remove-source-files') ? paths.slice(0, -1) : []),
  ];
};

export const findRoots = (args: readonly string[]) => {
  const from = args.findIndex(a => !/^-[HLPEXdsx]+$/.test(a));
  const rest = from < 0 ? [] : args.slice(from);
  const end = rest.findIndex(a => /^[-(!]/.test(a));
  const roots = end < 0 ? rest : rest.slice(0, end);
  return roots.length ? roots : ['.'];
};
const FIND_EXEC = new Set(['-exec', '-execdir', '-ok', '-okdir']);
const REMOVE = new Set(['rm', 'mv', 'shred', 'unlink', 'truncate']);

const wrappedFindDestroyer = (args: readonly string[]) => {
  for (let i = 0; i < args.length; i++) {
    if (!FIND_EXEC.has(args[i])) continue;
    const start = i + 1;
    while (++i < args.length && args[i] !== ';' && args[i] !== '+') { /* read one action */ }
    const { words, at } = unwrap(args.slice(start, i), tokenize);
    if (REMOVE.has(words[at]?.split('/').pop() ?? '')) return true;
  }
  return false;
};

const directFindDestroyer = (raw: string) => /\s-delete\b|\s-exec(dir)?\s+(\S*\/)?(rm|mv|shred|unlink|truncate)\b/.test(raw);
export const findDestroys = (raw: string) =>
  directFindDestroyer(raw) || wrappedFindDestroyer(parseSegment(raw).args);

const CODE_CALL = /\b(?:rmtree|rmSync|rm|rename|renameSync|move)\(\s*(['"`])((?:(?!\1)[^\\\n])*)\1/g;
/** Folders that code removes whole: shutil.rmtree, a recursive rm, or a rename. */
export const codeTargets = (code: string) =>
  /rmtree|recursive|rename|shutil\.move/.test(code) ? [...code.matchAll(CODE_CALL)].map(m => m[2]) : [];

export const targetsOf = (s: Segment): string[] => {
  if (s.program === 'rm') return rmTargets(s.args);
  if (s.program === 'mv') return mvTargets(s.args);
  if (s.program === 'rsync') return rsyncTargets(s.args);
  return s.program === 'find' && (directFindDestroyer(s.raw) || wrappedFindDestroyer(s.args)) ? findRoots(s.args) : [];
};
