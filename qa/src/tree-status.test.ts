import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupTempDirs, git, initFixtureRepo, makeTempDir } from './check-repo-fixture';
import { treeStatus } from './tree-status';

vi.setConfig({ testTimeout: 60_000 });
afterEach(cleanupTempDirs);

const sources = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? sources(p) : p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [];
});

describe('dirty-tree samples ignore the local status.showUntrackedFiles setting', () => {
  it('reports an untracked file even when the repository hides untracked files', { meta: { guards: ['R182.2'] } }, () => {
    const { repo, env } = initFixtureRepo(['qa/example.ts']);
    git(repo, env, ['config', 'status.showUntrackedFiles', 'no']);
    writeFileSync(join(repo, 'qa', 'unverified.test.ts'), 'export {};\n');
    expect(git(repo, env, ['status', '--porcelain'])).toBe('');
    expect(treeStatus(repo)).toContain('?? qa/unverified.test.ts');
  });

  it('fails hard instead of reporting clean when git status cannot run', () => {
    expect(() => treeStatus(makeTempDir('tutor-not-a-repo-'))).toThrow(/git status failed/);
  });

  it('is the only way qa sources sample the tree: no plain `status --porcelain` remains', () => {
    const plain = sources(import.meta.dirname).filter((f) => /'status',\s*'--porcelain'(?!,\s*'--untracked-files=normal')|status --porcelain['"`]/.test(readFileSync(f, 'utf8')));
    expect(plain).toEqual([]);
  });
});
