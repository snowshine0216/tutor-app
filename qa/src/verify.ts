// I/O edge of `npm run verify`: run each step from the repo root, then write qa/runs/<run>/report.{json,md}.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildReport, exitCode, renderMarkdown, runDirName, type Step } from './report';
import { VERIFY_STEPS } from './steps';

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
const sha = git(root, ['rev-parse', 'HEAD']);
const dirty = git(root, ['status', '--porcelain']).length > 0;
const startedAt = new Date().toISOString();

const report = buildReport({ sha, dirty, startedAt, steps: VERIFY_STEPS.map((s) => runStep(root, s)) });
const dir = join(root, 'qa', 'runs', runDirName(startedAt, sha));
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(join(dir, 'report.md'), renderMarkdown(report));
writeFileSync(join(root, 'qa', 'runs', 'latest'), `${dir}\n`);
process.stdout.write(`\n${renderMarkdown({ ...report, steps: report.steps.map((s) => ({ ...s, output: s.status === 'fail' ? s.output : '' })) })}\nreport: ${dir}/report.md\n`);
process.exit(exitCode(report));
