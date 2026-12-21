// Disposable git repositories (with the reviewed adapter and the pinned runner) for the bridge tests.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const tempDirs: string[] = [];

export const cleanupTempDirs = (): void => {
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
};

export const makeTempDir = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
};

export const git = (cwd: string, env: NodeJS.ProcessEnv, args: string[]): string =>
  execFileSync('git', args, { cwd, env, encoding: 'utf8' });

const gitEnv = (home: string): NodeJS.ProcessEnv => ({
  PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
});

const writeFiles = (repo: string, files: readonly string[]): void => files.forEach((rel) => {
  const dest = join(repo, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, '// base\n');
});

export const initFixtureRepo = (files: readonly string[], editAdapter?: (adapter: Record<string, unknown>) => Record<string, unknown>) => {
  const repo = makeTempDir('tutor-policy-repo-');
  const home = makeTempDir('tutor-policy-home-');
  const env = gitEnv(home);
  git(repo, env, ['init', '-b', 'main']);
  cpSync(join(REPO_ROOT, '.trust-loop'), join(repo, '.trust-loop'), { recursive: true });
  cpSync(join(REPO_ROOT, 'qa', 'vendor', 'trust-loop'), join(repo, 'qa', 'vendor', 'trust-loop'), { recursive: true });
  if (editAdapter) {
    const file = join(repo, '.trust-loop', 'adapter.json');
    writeFileSync(file, JSON.stringify(editAdapter(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>), null, 2));
  }
  writeFiles(repo, files);
  git(repo, env, ['add', '.']);
  git(repo, env, ['commit', '-m', 'base']);
  return { repo, home, env, base: git(repo, env, ['rev-parse', 'HEAD']).trim() };
};

export const commitEdit = (repo: string, env: NodeJS.ProcessEnv, rel: string, content = '// changed\n'): void => {
  const dest = join(repo, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, content);
  git(repo, env, ['add', rel]);
  git(repo, env, ['commit', '-m', `edit ${rel}`]);
};
