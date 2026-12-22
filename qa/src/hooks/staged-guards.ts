// I/O of S4's guard comparison: the staged files as HEAD, the index and (in a merge) MERGE_HEAD and the common ancestor
// hold them.
import { spawnSync } from 'node:child_process';
import { mergeBase, readBlobs } from '../checks/repo-files';
import { isCode, type SourceFile } from '../checks/types';
import { guardDrift, type Drift } from '../guards/drift';

const git = (root: string, args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const commitOf = (root: string, ref: string): string | undefined =>
  git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).stdout.trim() || undefined;

// Without rename detection, so a renamed file shows its old path too.
const changed = (root: string, ref: string | undefined): string[] => (ref
  ? git(root, ['diff', '--cached', '--name-only', '--no-renames', '-z', ref]).stdout.split('\0').filter(Boolean)
  : []);

const read = (root: string, rev: string | undefined, paths: readonly string[]): SourceFile[] => {
  if (rev === undefined) return [];
  const texts = readBlobs(root, paths.map((p) => `${rev}:${p}`));
  return paths.flatMap((path, i) => (texts[i] === undefined ? [] : [{ path, text: texts[i] }]));
};

export const stagedGuardDrift = (root: string): Drift[] => {
  const head = commitOf(root, 'HEAD');
  if (!head) return [];
  const theirs = commitOf(root, 'MERGE_HEAD');
  const paths = [...new Set([...changed(root, head), ...changed(root, theirs)])].filter(isCode);
  const merge = theirs
    ? { theirs: read(root, theirs, paths), base: read(root, mergeBase(root, head, theirs), paths) }
    : undefined;
  return guardDrift(read(root, '', paths), read(root, head, paths), merge);
};
