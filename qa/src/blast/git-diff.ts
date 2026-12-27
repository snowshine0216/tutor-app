import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readTree } from '../checks/repo-files';
import type { Change } from './level';

export const gitText = (root: string, ...args: string[]) => execFileSync('git', args, {
  cwd: root, stdio: 'pipe', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1' },
});

export const byPath = (root: string, rev: string, accept: (p: string) => boolean) =>
  Object.fromEntries(readTree(root, rev, accept).map(f => [f.path, f.text]));

export const workingText = (root: string, path: string): string | undefined => {
  const file = join(root, path);
  try {
    if (lstatSync(file).isFile()) return readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return undefined;
};

const modesOf = (output: string): Set<string> => {
  const rows = output.split('\0');
  return new Set(rows.flatMap((row, i) => {
    const modes = i % 2 === 0 ? /^:(\d+) (\d+) /.exec(row)?.slice(1) : undefined;
    return modes?.some(mode => !['000000', '100644', '100755'].includes(mode)) ? [rows[i + 1]] : [];
  }));
};

const statChanges = (output: string, special: ReadonlySet<string>): Change[] => output.split('\0').filter(Boolean).map(row => {
  const match = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(row);
  if (!match) throw new Error('unreadable git diff entry');
  const [, added, deleted, path] = match;
  return { path, lines: Number(added) + Number(deleted), special: added === '-' || special.has(path) };
});

export const untracked = (root: string) => gitText(root, 'ls-files', '-z', '--others', '--exclude-standard').split('\0').filter(Boolean);

export const changedPaths = (root: string, base: string, tip: string, working: boolean): Change[] => {
  const args = ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '-z'];
  const revs = working ? [base] : [base, tip];
  const special = modesOf(gitText(root, ...args, '--raw', ...revs, '--'));
  const tracked = statChanges(gitText(root, ...args, '--numstat', ...revs, '--'), special);
  const known = new Set(tracked.map(c => c.path));
  const added = working ? untracked(root).filter(p => !known.has(p)).map(path => {
    const text = workingText(root, path);
    return { path, lines: text?.split('\n').length ?? 0, special: text === undefined || text.includes('\0') };
  }) : [];
  return [...tracked, ...added];
};
