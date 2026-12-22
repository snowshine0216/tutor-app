// I/O edge shared by the check runner and the C10 baseline generator: the tracked or new (not ignored) files of a checkout.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BaseSnapshot, SourceFile } from './types';

export const repoRoot = (cwd?: string): string => spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' }).stdout.trim();

// Only Git supplies the reviewed snapshot. Missing revisions fail closed in C10.
export const readBaseFiles = (root: string, paths: readonly string[]): BaseSnapshot | undefined => {
  const git = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const rev = git('merge-base', 'HEAD', 'origin/main');
  const sha = rev.status === 0 ? rev.stdout.trim() : '';
  if (!sha) return undefined;
  const copies = paths.flatMap((path) => { const r = git('show', `${sha}:${path}`); return r.status === 0 ? [[path, r.stdout] as const] : []; });
  return { rev: sha, files: new Map(copies) };
};

export const readRepoFiles =(root: string, accept: (path: string) => boolean): SourceFile[] =>
  spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .stdout.split('\n').filter((p) => p && accept(p)).flatMap((path) => {
      try { return [{ path, text: readFileSync(join(root, path), 'utf8') }]; } catch { return []; } // deleted in the working tree
    });
