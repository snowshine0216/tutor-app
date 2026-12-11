// I/O edge of `npm run verify`: run each step from the repo root, then write qa/runs/<run>/report.{json,md} and
// tests.json (every test with its status, so verify:done can check that a cited test ran and passed in this run).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildReport, exitCode, renderMarkdown, runDirName, type Step } from './report';
import { testRows } from './runfiles';
import { TEST_RESULTS_FILE, VERIFY_STEPS } from './steps';

const git = (root: string, args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim();

const runStep = (root: string, s: { name: string; command: string }): Step => {
  process.stdout.write(`verify: ${s.name} … `);
  const t0 = performance.now();
  const r = spawnSync(s.command, { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const status = r.status === 0 ? 'pass' : 'fail';
  process.stdout.write(`${status}\n`);
  return { ...s, status, durationMs: Math.round(performance.now() - t0), output: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

const root = git(process.cwd(), ['rev-parse', '--show-toplevel']);
const workspaces = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { workspaces: string[] }).workspaces;
const resultFiles = workspaces.map((w) => join(root, w, TEST_RESULTS_FILE));
resultFiles.forEach((f) => rmSync(f, { force: true }));

const sha = git(root, ['rev-parse', 'HEAD']);
const dirtyBefore = git(root, ['status', '--porcelain']).length > 0;
const startedAt = new Date().toISOString();
const steps = VERIFY_STEPS.map((s) => runStep(root, s));
// Sampled again after the steps: a step that rewrites a tracked file makes the run unfit as evidence (review #14).
const dirty = dirtyBefore || git(root, ['status', '--porcelain']).length > 0;

const report = buildReport({ sha, dirty, startedAt, steps });
const dir = join(root, 'qa', 'runs', runDirName(startedAt, sha));
mkdirSync(dir, { recursive: true });
const tests = resultFiles.filter(existsSync).flatMap((f) => testRows(JSON.parse(readFileSync(f, 'utf8')), root));
resultFiles.forEach((f) => rmSync(f, { force: true }));
writeFileSync(join(dir, 'tests.json'), `${JSON.stringify(tests, null, 1)}\n`);
writeFileSync(join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(join(dir, 'report.md'), renderMarkdown(report));
writeFileSync(join(root, 'qa', 'runs', 'latest'), `${dir}\n`);
process.stdout.write(`\n${renderMarkdown({ ...report, steps: report.steps.map((s) => ({ ...s, output: s.status === 'fail' ? s.output : '' })) })}\n${tests.length} tests recorded\nreport: ${dir}/report.md\n`);
process.exit(exitCode(report));
