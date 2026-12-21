import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fullSteps } from './check-fixture';
import { cleanupTempDirs, commitEdit, git, initFixtureRepo, makeTempDir, REPO_ROOT } from './check-repo-fixture';
import { writeReceipt } from './check-run-files';

afterEach(cleanupTempDirs);
const tsx = join(REPO_ROOT, 'node_modules', '.bin', 'tsx');
const cli = (file: string, args: string[], cwd = REPO_ROOT) =>
  spawnSync(tsx, [join(REPO_ROOT, 'qa', 'src', file), ...args], { cwd, encoding: 'utf8' });

// A committed change plus a clean verify run bound to HEAD by a receipt, all in a disposable repository.
type Overrides = { report?: (r: Record<string, unknown>) => Record<string, unknown>; corrections?: string };
const cleanRun = (over: Overrides = {}) => {
  const fx = initFixtureRepo(['qa/example.ts']);
  commitEdit(fx.repo, fx.env, 'qa/example.ts');
  const sha = git(fx.repo, fx.env, ['rev-parse', 'HEAD']).trim();
  const dir = join(makeTempDir('tutor-run-'), 'r1');
  mkdirSync(dir);
  const report = { sha, dirty: false, ok: true, startedAt: 't', steps: fullSteps() };
  writeFileSync(join(dir, 'report.json'), JSON.stringify((over.report ?? ((r) => r))(report)));
  writeFileSync(join(dir, 'tests.json'), JSON.stringify([{ file: 'qa/src/x.test.ts', name: 't', status: 'passed' }]));
  writeFileSync(join(dir, 'corrections.json'), over.corrections ?? JSON.stringify({ rows: 1, problems: [] }));
  writeReceipt(dir, { sha, dirty: (report as Record<string, unknown>).dirty as boolean, startedAt: 't' });
  return { ...fx, dir, args: ['--base', fx.base, '--run', dir, '--strict'] };
};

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

  it('is not COMPLETE once an uncommitted edit follows the clean run', () => {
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

describe('checks:verify validates the structure of the native artifacts', () => {
  const strict = (over: Overrides) => {
    const { repo, args } = cleanRun(over);
    return cli('check-cli.ts', args, repo);
  };
  const noDirty = (r: Record<string, unknown>) => { const { dirty: _d, ...rest } = r; return rest; };

  it('is INCOMPLETE when report.dirty is omitted from the report and the receipt', () => {
    const r = strict({ report: noDirty });
    expect([r.status, r.stdout]).toEqual([1, expect.stringMatching(/INCOMPLETE[\s\S]*report\.dirty is missing or not the boolean false/)]);
  });

  it('is INCOMPLETE when corrections.json holds null or the wrong shape', () => {
    for (const corrections of ['null', JSON.stringify({ rows: '1', problems: [] }), JSON.stringify({ rows: 1, problems: [3] })]) {
      const r = strict({ corrections });
      expect([r.status, r.stdout]).toEqual([1, expect.stringMatching(/INCOMPLETE[\s\S]*corrections\.json must be an object/)]);
    }
  });

  it('is INCOMPLETE when a report field has the wrong type', () => {
    const r = strict({ report: (rep) => ({ ...rep, ok: 'true', steps: 'all' }) });
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/report\.ok is not a boolean/);
    expect(r.stdout).toMatch(/report\.steps is not an array/);
  });
});

describe('verify refuses a symlinked run folder ancestor', () => {
  it('exits non-zero before running anything and leaves the external folder empty', () => {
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
