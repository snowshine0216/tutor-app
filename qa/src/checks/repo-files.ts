// I/O edge shared by the check runner and the C10 baseline generator: the tracked or new (not ignored) files of a checkout.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE_PREFIX, BASE_REV } from './limits-provenance';
import type { SourceFile } from './types';

export const repoRoot = (cwd?: string): string => spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' }).stdout.trim();

// The reviewed base's copies of `paths` as `@base/<path>` files plus `@base/.rev` (merge-base of HEAD and origin/main, the
// base task-verdict.ts uses). Empty when there is no base: C10 then reports its baseline UNPROVEN. A path the base lacks is skipped.
export const readBaseFiles = (root: string, paths: readonly string[]): SourceFile[] => {
  const git = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const rev = git('merge-base', 'HEAD', 'origin/main');
  const sha = rev.status === 0 ? rev.stdout.trim() : '';
  if (!sha) return [];
  const copies = paths.flatMap((path) => { const r = git('show', `${sha}:${path}`); return r.status === 0 ? [{ path: `${BASE_PREFIX}${path}`, text: r.stdout }] : []; });
  return [{ path: BASE_REV, text: sha }, ...copies];
};

export const readRepoFiles =(root: string, accept: (path: string) => boolean): SourceFile[] =>
  spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .stdout.split('\n').filter((p) => p && accept(p)).flatMap((path) => {
      try { return [{ path, text: readFileSync(join(root, path), 'utf8') }]; } catch { return []; } // deleted in the working tree
    });
