// I/O edge shared by the check runner and the C10 baseline generator: the tracked or new (not ignored) files of a checkout.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SourceFile } from './types';

export const repoRoot = (cwd?: string): string => spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' }).stdout.trim();

export const readRepoFiles = (root: string, accept: (path: string) => boolean): SourceFile[] =>
  spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .stdout.split('\n').filter((p) => p && accept(p)).flatMap((path) => {
      try { return [{ path, text: readFileSync(join(root, path), 'utf8') }]; } catch { return []; } // deleted in the working tree
    });
