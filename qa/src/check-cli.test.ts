import { readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanRun, cli } from './check-cli-fixture';
import { cleanupTempDirs, git, initFixtureRepo, makeTempDir } from './check-repo-fixture';

// These tests spawn the CLI or git child processes; a loaded CI runner needs far more than the 5 s default.
vi.setConfig({ testTimeout: 60_000 });

afterEach(cleanupTempDirs);
describe('trust-loop bridge CLIs refuse a vacuous comparison', () => {
  it('checks:verify exits 2 without --base', () => {
    const r = cli('check-cli.ts', ['--strict']);
    expect([r.status, r.stderr]).toEqual([2, expect.stringMatching(/needs an explicit --base/)]);
  });

  it('checks:plan exits 2 without --base unless --worktree', () => {
    const r = cli('check-policy.ts', []);
    expect([r.status, r.stderr]).toEqual([2, expect.stringMatching(/needs --base/)]);
  });
});

describe('checks:verify against uncommitted edits', () => {
  it('reports COMPLETE for a clean committed tree and its matching run', () => {
    const { repo, args } = cleanRun();
    const r = cli('check-cli.ts', args, repo);
    expect(r.stdout).toMatch(/evidence \(report-only\): COMPLETE/);
    expect(r.status).toBe(0);
  });

  it('is not COMPLETE once an uncommitted edit follows the clean run', { meta: { guards: ['R163.1'] } }, () => {
    const { repo, args } = cleanRun();
    writeFileSync(join(repo, 'qa', 'example.ts'), 'export const = ;\n');
    const r = cli('check-cli.ts', args, repo);
    expect(r.stdout).not.toMatch(/COMPLETE/);
    expect(r.stdout).toMatch(/uncommitted change.*qa\/example\.ts/);
    expect(r.status).toBe(1);
  });

  it('refuses --worktree with exit 2', () => {
    const { repo, args } = cleanRun();
    const r = cli('check-cli.ts', [...args, '--worktree'], repo);
    expect([r.status, r.stderr]).toEqual([2, expect.stringMatching(/--worktree is planning-only/)]);
  });
});

describe('checks:verify when the repository hides untracked files', () => {
  it('is not COMPLETE once an untracked test follows the clean run, whatever status.showUntrackedFiles says', { meta: { guards: ['R182.1'] } }, () => {
    const { repo, args, env } = cleanRun();
    git(repo, env, ['config', 'status.showUntrackedFiles', 'no']);
    expect(cli('check-cli.ts', args, repo).status).toBe(0);
    writeFileSync(join(repo, 'qa', 'unverified.test.ts'), 'export {};\n');
    const r = cli('check-cli.ts', args, repo);
    expect(r.status).toBe(1);
    expect(r.stdout).not.toMatch(/evidence \(report-only\): COMPLETE/);
  });
});

describe('verify refuses a symlinked run folder ancestor', () => {
  it('exits non-zero before running anything and leaves the external folder empty', { meta: { guards: ['R170.3'] } }, () => {
    const fx = initFixtureRepo(['qa/example.ts']);
    writeFileSync(join(fx.repo, 'package.json'), JSON.stringify({ workspaces: [] }));
    const external = makeTempDir('tutor-external-');
    symlinkSync(external, join(fx.repo, 'qa', 'runs'));
    const r = cli('verify.ts', [], fx.repo);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/symbolic link/);
    expect(readdirSync(external)).toEqual([]);
  });
});
