// Real-CLI fixtures: a disposable repository with a committed change and a clean verify run bound to HEAD by a receipt.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fullSteps } from './check-fixture';
import { commitEdit, git, initFixtureRepo, makeTempDir, REPO_ROOT } from './check-repo-fixture';
import { writeReceipt } from './check-run-files';

export const cli = (file: string, args: string[], cwd = REPO_ROOT) =>
  spawnSync(join(REPO_ROOT, 'node_modules', '.bin', 'tsx'), [join(REPO_ROOT, 'qa', 'src', file), ...args], { cwd, encoding: 'utf8' });

export type Overrides = { report?: (r: Record<string, unknown>) => Record<string, unknown>; corrections?: string; checks?: string | null; tests?: string; e2e?: unknown; adapter?: (a: Record<string, unknown>) => Record<string, unknown> };
export const cleanRun = (over: Overrides = {}) => {
  const fx = initFixtureRepo(['qa/example.ts'], over.adapter);
  commitEdit(fx.repo, fx.env, 'qa/example.ts');
  const sha = git(fx.repo, fx.env, ['rev-parse', 'HEAD']).trim();
  const dir = join(makeTempDir('tutor-run-'), 'r1');
  mkdirSync(dir);
  const steps = fullSteps().map((st) => ({ ...st, command: `npm run ${st.name}`, durationMs: 1, output: '' }));
  const report = { sha, dirty: false, ok: true, startedAt: 't', steps, failed: [], skipped: [], durationMs: 1 };
  writeFileSync(join(dir, 'report.json'), JSON.stringify((over.report ?? ((r) => r))(report)));
  writeFileSync(join(dir, 'tests.json'), over.tests ?? JSON.stringify([{ file: 'qa/src/x.test.ts', name: 't', status: 'passed' }]));
  writeFileSync(join(dir, 'corrections.json'), over.corrections ?? JSON.stringify({ rows: 1, groups: 1, members: 1, problems: [], outcomes: [{ key: 'R1.1', status: 'passed', problems: [] }] }));
  if (over.checks !== null) writeFileSync(join(dir, 'checks.json'), over.checks ?? JSON.stringify([{ id: 'C5', status: 'passed' }]));
  if (over.e2e !== undefined) { mkdirSync(join(dir, 'e2e')); writeFileSync(join(dir, 'e2e', 'e2e.json'), JSON.stringify(over.e2e)); }
  writeReceipt(dir, { sha, dirty: (report as Record<string, unknown>).dirty as boolean, startedAt: 't' });
  return { ...fx, dir, args: ['--base', fx.base, '--run', dir, '--strict'] };
};

