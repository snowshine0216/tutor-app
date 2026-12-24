import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { cleanupTempDirs, git, makeTempDir } from '../check-repo-fixture';
import { readRepoFiles } from './repo-files';

afterAll(cleanupTempDirs);

it('reads tracked and untracked Chinese paths and skips deleted files', { meta: { guards: ['R297.1'] } }, () => {
  const repo = makeTempDir('qa-repo-files-');
  const env = { PATH: process.env.PATH, HOME: makeTempDir('qa-repo-files-home-'), GIT_CONFIG_NOSYSTEM: '1' };
  git(repo, env, ['init', '-q']);
  git(repo, env, ['config', 'core.quotePath', 'true']);
  mkdirSync(join(repo, 'docs'));
  writeFileSync(join(repo, 'docs/cat.ts'), '// ASCII\n');
  writeFileSync(join(repo, 'docs/猫.ts'), '// tracked\n');
  writeFileSync(join(repo, 'docs/狗.ts'), '// untracked\n');
  writeFileSync(join(repo, 'docs/deleted.ts'), '// deleted\n');
  git(repo, env, ['add', 'docs/cat.ts', 'docs/猫.ts', 'docs/deleted.ts']);
  rmSync(join(repo, 'docs/deleted.ts'));

  expect(readRepoFiles(repo, (path) => path.endsWith('.ts')).sort((a, b) => a.path.localeCompare(b.path))).toEqual([
    { path: 'docs/cat.ts', text: '// ASCII\n' },
    { path: 'docs/狗.ts', text: '// untracked\n' },
    { path: 'docs/猫.ts', text: '// tracked\n' },
  ].sort((a, b) => a.path.localeCompare(b.path)));
});
