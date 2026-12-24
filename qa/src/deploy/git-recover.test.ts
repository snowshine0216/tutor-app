import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fetchMain } from '../../../deploy/src/git';
import { initUpstream } from './git-fixture';
import type { Layout } from '../../../deploy/src/types';
import './test-timeout';

const layoutOf = (root: string): Layout => ({
  repoGit: join(root, 'repo.git'),
  releases: join(root, 'releases'), current: join(root, 'current'), dataDir: join(root, 'data'),
  dbFile: join(root, 'data', 'tutor.sqlite'), stateDir: join(root, 'state'), backupDir: join(root, 'backups'),
  nodeBin: '/opt/tutor/node/bin', livePort: 1, preflightPort: 2, envFile: join(root, 'env'),
  buildHome: join(root, 'build'), preflightRoot: join(root, 'pre'),
});

const cloneBare = (upstream: string, dest: string): void => {
  const ran = spawnSync('git', ['clone', '--bare', upstream, dest], { encoding: 'utf8' });
  if (ran.status !== 0) throw new Error(ran.stderr);
};

describe('git cache recovers from a hard kill', () => {
  it('reports Git stderr when the first clone is refused', { meta: { guards: ['R292.5'] } }, () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-git-denied-'));
    const spawn = () => ({ status: 128, stdout: '', stderr: 'Permission denied (publickey)' });
    try {
      expect(() => fetchMain(layoutOf(root), 'git@example.test:tutor.git', spawn))
        .toThrow(/fetch failed.*clone failed.*Permission denied \(publickey\)/);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('clears stale lock files and the index, then fetches', { meta: { guards: ['R278.1'] } }, () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-git-lock-'));
    const { work, bare } = initUpstream(root);
    const layout = layoutOf(root);
    cloneBare(bare, layout.repoGit);
    writeFileSync(join(layout.repoGit, 'index.lock'), 'stale');
    writeFileSync(join(layout.repoGit, 'index'), 'stale-index');
    mkdirSync(join(layout.repoGit, 'refs', 'heads'), { recursive: true });
    writeFileSync(join(layout.repoGit, 'refs', 'heads', 'main.lock'), 'stale');
    writeFileSync(join(layout.repoGit, 'packed-refs.lock'), 'stale');
    expect(fetchMain(layout, bare)).toMatch(/^[0-9a-f]{40}$/);
    expect(existsSync(join(layout.repoGit, 'index.lock'))).toBe(false);
    expect(existsSync(join(layout.repoGit, 'refs', 'heads', 'main.lock'))).toBe(false);
    expect(existsSync(join(layout.repoGit, 'packed-refs.lock'))).toBe(false);
    expect(existsSync(join(layout.repoGit, 'index'))).toBe(false);
    expect(work).toBeTruthy();
  });

  it('reclones a half-made repo.git and removes a leftover temporary clone', { meta: { guards: ['R278.2'] } }, () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-git-half-'));
    const { bare } = initUpstream(root);
    const layout = layoutOf(root);
    mkdirSync(layout.repoGit);
    writeFileSync(join(layout.repoGit, 'HEAD'), 'broken');
    mkdirSync(`${layout.repoGit}.tmp`);
    writeFileSync(join(`${layout.repoGit}.tmp`, 'junk'), 'x');
    expect(fetchMain(layout, bare)).toMatch(/^[0-9a-f]{40}$/);
    expect(existsSync(`${layout.repoGit}.tmp`)).toBe(false);
    expect(existsSync(join(layout.repoGit, 'HEAD'))).toBe(true);
  });

  it('reclones when refs/heads/main is empty and still fetches', { meta: { guards: ['R287.1'] } }, () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-git-empty-main-'));
    const { bare } = initUpstream(root);
    const layout = layoutOf(root);
    cloneBare(bare, layout.repoGit);
    writeFileSync(join(layout.repoGit, 'refs', 'heads', 'main'), '');
    expect(fetchMain(layout, bare)).toMatch(/^[0-9a-f]{40}$/);
  });

  it('deletes only the top-level index, not a nested file of that name', { meta: { guards: ['R287.2'] } }, () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-git-nested-index-'));
    const { bare } = initUpstream(root);
    const layout = layoutOf(root);
    cloneBare(bare, layout.repoGit);
    mkdirSync(join(layout.repoGit, 'objects', 'keep'), { recursive: true });
    writeFileSync(join(layout.repoGit, 'index'), 'stale-index');
    writeFileSync(join(layout.repoGit, 'objects', 'keep', 'index'), 'keep-me');
    expect(fetchMain(layout, bare)).toMatch(/^[0-9a-f]{40}$/);
    expect(existsSync(join(layout.repoGit, 'index'))).toBe(false);
    expect(existsSync(join(layout.repoGit, 'objects', 'keep', 'index'))).toBe(true);
  });

  it('keeps a valid bare repository when fetch fails for a network reason', { meta: { guards: ['R278.3'] } }, () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-git-net-'));
    const { bare } = initUpstream(root);
    const layout = layoutOf(root);
    cloneBare(bare, layout.repoGit);
    expect(() => fetchMain(layout, join(root, 'missing.git'))).toThrow(/fetch failed/);
    expect(existsSync(join(layout.repoGit, 'HEAD'))).toBe(true);
  });
});
