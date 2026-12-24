import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import type { Layout } from './types.ts';

const git = (args: readonly string[]): { status: number; stdout: string; stderr: string } => {
  const r = spawnSync('git', [...args], { encoding: 'utf8' });
  return { status: r.status ?? 1, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() };
};

export const fetchMain = (layout: Layout, upstream: string): string => {
  if (!existsSync(layout.repoGit)) {
    const cloned = git(['clone', '--bare', upstream, layout.repoGit]);
    if (cloned.status !== 0) throw new Error(`fetch failed: ${cloned.stderr || cloned.stdout}`);
  }
  const fetched = git(['--git-dir', layout.repoGit, 'fetch', upstream, '+refs/heads/main:refs/heads/main']);
  if (fetched.status !== 0) throw new Error(`fetch failed: ${fetched.stderr || fetched.stdout}`);
  const tip = git(['--git-dir', layout.repoGit, 'rev-parse', 'refs/heads/main']);
  if (tip.status !== 0) throw new Error(`fetch failed: ${tip.stderr || tip.stdout}`);
  return tip.stdout;
};

export const descendsFrom = (layout: Layout, live: string, tip: string): boolean =>
  git(['--git-dir', layout.repoGit, 'merge-base', '--is-ancestor', live, tip]).status === 0;

export const exportRelease = (layout: Layout, sha: string): string => {
  const dest = `${layout.releases}/${sha}`;
  mkdirSync(dest, { recursive: true });
  const exported = git(['--git-dir', layout.repoGit, '--work-tree', dest, 'checkout', '-f', sha, '--', '.']);
  if (exported.status !== 0) throw new Error(`export failed: ${exported.stderr || exported.stdout}`);
  return dest;
};
