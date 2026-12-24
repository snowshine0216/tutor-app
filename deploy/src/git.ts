import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { Layout, RunResult } from './types.ts';

export const DEFAULT_UPSTREAM = 'git@github.com:snowshine0216/tutor-app.git';
export const GIT_TIMEOUT_MS = 60_000;

export type GitSpawn = (args: readonly string[], opts: { env: Record<string, string>; timeout: number }) => RunResult;

export const gitSshCommand = (): string =>
  'ssh -i /etc/tutor/deploy_key -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=/etc/tutor/known_hosts -o StrictHostKeyChecking=yes -o ConnectTimeout=15';

export const gitEnv = (): Record<string, string> => ({
  PATH: process.env.PATH ?? '/usr/bin:/bin',
  GIT_SSH_COMMAND: gitSshCommand(),
  GIT_TERMINAL_PROMPT: '0',
});

const realGit: GitSpawn = (args, opts) => {
  const r = spawnSync('git', [...args], { encoding: 'utf8', env: opts.env, timeout: opts.timeout, maxBuffer: 16 * 1024 * 1024 });
  return { status: r.status ?? 1, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() };
};

const git = (spawn: GitSpawn, args: readonly string[]): RunResult => spawn(args, { env: gitEnv(), timeout: GIT_TIMEOUT_MS });

const walkLocks = (dir: string): void => {
  if (!existsSync(dir)) return;
  readdirSync(dir).forEach((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { walkLocks(path); return; }
    if (name.endsWith('.lock') || name === 'index') unlinkSync(path);
  });
};

const validBare = (repoGit: string): boolean =>
  existsSync(join(repoGit, 'HEAD')) && existsSync(join(repoGit, 'objects')) && existsSync(join(repoGit, 'refs'));

const drop = (path: string): void => {
  if (existsSync(path)) rmSync(path, { recursive: true, force: true });
};

export const prepareRepo = (layout: Layout): void => {
  drop(`${layout.repoGit}.tmp`);
  if (existsSync(layout.repoGit) && !validBare(layout.repoGit)) drop(layout.repoGit);
  if (existsSync(layout.repoGit)) walkLocks(layout.repoGit);
};

export const fetchMain = (layout: Layout, upstream: string, spawn: GitSpawn = realGit): string => {
  prepareRepo(layout);
  if (!existsSync(layout.repoGit)) cloneBare(layout, upstream, spawn);
  const fetched = git(spawn, ['--git-dir', layout.repoGit, 'fetch', upstream, '+refs/heads/main:refs/heads/main']);
  if (fetched.status !== 0) throw new Error(`fetch failed: ${fetched.stderr || fetched.stdout}`);
  const tip = git(spawn, ['--git-dir', layout.repoGit, 'rev-parse', 'refs/heads/main']);
  if (tip.status !== 0) throw new Error(`fetch failed: ${tip.stderr || tip.stdout}`);
  return tip.stdout;
};

const cloneBare = (layout: Layout, upstream: string, spawn: GitSpawn): void => {
  const tmp = `${layout.repoGit}.tmp`;
  drop(tmp);
  const cloned = git(spawn, ['clone', '--bare', upstream, tmp]);
  if (cloned.status !== 0) { drop(tmp); throw new Error(`fetch failed: ${cloned.stderr || cloned.stdout}`); }
  if (existsSync(tmp)) renameSync(tmp, layout.repoGit);
};

export const descendsFrom = (layout: Layout, live: string, tip: string, spawn: GitSpawn = realGit): boolean =>
  git(spawn, ['--git-dir', layout.repoGit, 'merge-base', '--is-ancestor', live, tip]).status === 0;

export const exportRelease = (layout: Layout, sha: string, spawn: GitSpawn = realGit): string => {
  const dest = `${layout.releases}/${sha}`;
  mkdirSync(dest, { recursive: true });
  const exported = git(spawn, ['--git-dir', layout.repoGit, '--work-tree', dest, 'checkout', '-f', sha, '--', '.']);
  if (exported.status !== 0) throw new Error(`export failed: ${exported.stderr || exported.stdout}`);
  return dest;
};
