import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const git = (cwd: string, args: readonly string[]) => {
  const r = spawnSync('git', [...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
};

export const initUpstream = (root: string): { work: string; bare: string } => {
  const work = join(root, 'work');
  const bare = join(root, 'upstream.git');
  mkdirSync(work);
  git(root, ['init', '--bare', '-b', 'main', bare]);
  git(work, ['init', '-b', 'main']);
  writeFileSync(join(work, 'README'), 'live\n');
  git(work, ['add', 'README']);
  git(work, ['-c', 'user.name=dev', '-c', 'user.email=dev@example.test', 'commit', '-m', 'live']);
  git(work, ['remote', 'add', 'origin', bare]);
  git(work, ['push', '-u', 'origin', 'main']);
  return { work, bare };
};

export const commitPush = (work: string, text: string): string => {
  writeFileSync(join(work, 'README'), `${text}\n`);
  git(work, ['add', 'README']);
  git(work, ['-c', 'user.name=dev', '-c', 'user.email=dev@example.test', 'commit', '-m', text]);
  git(work, ['push', 'origin', 'main']);
  return git(work, ['rev-parse', 'HEAD']);
};

export const rewriteMain = (work: string): string => {
  git(work, ['checkout', '--orphan', 'rewritten']);
  writeFileSync(join(work, 'README'), 'rewritten\n');
  git(work, ['add', 'README']);
  git(work, ['-c', 'user.name=dev', '-c', 'user.email=dev@example.test', 'commit', '-m', 'rewritten']);
  git(work, ['branch', '-M', 'main']);
  git(work, ['push', '--force', 'origin', 'main']);
  return git(work, ['rev-parse', 'HEAD']);
};

export const shaOf = (work: string): string => git(work, ['rev-parse', 'HEAD']);
