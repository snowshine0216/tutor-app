// Shared floor outside qa/src/blast/: paths the parent always reviews, read from Git or GitHub (never from the level).
import { execFileSync } from 'node:child_process';
import { isPolicyInput } from './acceptance';
import { EVAL_PATHS } from './evidence';

export const DEFAULT_BASE_REF = 'refs/remotes/origin/main';

export const isParentReviewed = (path: string): boolean =>
  isPolicyInput(path) || path.startsWith('qa/') || EVAL_PATHS.includes(path) ||
  path === 'shared/src/verify.ts' || path.startsWith('backend/src/store/') ||
  /(^|\/)package(-lock)?\.json$/.test(path);

export const parentReviewedPaths = (paths: readonly string[]): string[] =>
  [...new Set(paths.filter(isParentReviewed))];

const gitOut = (root: string, args: string[]): string => execFileSync('git', args, {
  cwd: root, stdio: 'pipe', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1' },
});

const untrackedPaths = (root: string): string[] =>
  gitOut(root, ['ls-files', '-z', '--others', '--exclude-standard', '--full-name']).split('\0').filter(Boolean);

export const changedPathsFromGit = (root: string, base = DEFAULT_BASE_REF, candidate = 'HEAD', working = false): string[] => {
  const tip = gitOut(root, ['rev-parse', '--verify', '--end-of-options', candidate + '^{commit}']).trim();
  const bases = gitOut(root, ['merge-base', '--all', tip, base]).trim().split('\n').filter(Boolean);
  if (bases.length !== 1 || !/^[a-f0-9]{40}$/.test(bases[0])) throw new Error('Cannot establish a unique merge base');
  const revs = working ? [bases[0]] : [bases[0], tip];
  const raw = gitOut(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--no-relative', '--ignore-submodules=none', '--name-only', '-z', ...revs, '--']);
  const tracked = raw.split('\0').filter(Boolean);
  return [...new Set(working ? [...tracked, ...untrackedPaths(root)] : tracked)];
};

export const parentReviewedFromGit = (root: string, base = DEFAULT_BASE_REF, candidate = 'HEAD', working = false): string[] =>
  parentReviewedPaths(changedPathsFromGit(root, base, candidate, working));
