// I/O edge of `npm run verify`: run each step from the repo root, then write qa/runs/<run>/report.{json,md} and
// tests.json (every test with its status, so verify:done can check that a cited test ran and passed in this run).
// The journeys write their screenshots, videos and traces into the same run folder (e2e/), and the report links them.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { parse } from 'yaml';
import { readRepoFiles } from './checks/repo-files';
import { isCode } from './checks/types';
import { extract } from './guards/extract';
import { correctionsReport } from './guards/report';
import { stepGaps } from './reconcile';
import { caseGaps } from './proof-coverage';
import { MAP_PATH } from './checks/coverage';
import { featureIds, journeyGaps, journeysFrom } from './journeys';
import { createRunDir, writeNoFollow } from './check-contain';
import { writeReceipt } from './check-run-files';
import { buildReport, exitCode, renderMarkdown, runDirName, type Step } from './report';
import { testRows } from './runfiles';
import { TEST_RESULTS_FILE, VERIFY_STEPS } from './steps';
import { treeStatus } from './tree-status';

const git = (root: string, args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim();

const runStep = (root: string, env: NodeJS.ProcessEnv, s: { name: string; command: string }): Step => {
  process.stdout.write(`verify: ${s.name} … `);
  const t0 = performance.now();
  const r = spawnSync(s.command, { cwd: root, env, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const status = r.status === 0 ? 'pass' : 'fail';
  process.stdout.write(`${status}\n`);
  return { ...s, status, durationMs: Math.round(performance.now() - t0), output: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

const root = git(process.cwd(), ['rev-parse', '--show-toplevel']);
const workspaces = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { workspaces: string[] }).workspaces;
const resultFiles = workspaces.map((w) => join(root, w, TEST_RESULTS_FILE));
resultFiles.forEach((f) => rmSync(f, { force: true }));

const sha = git(root, ['rev-parse', 'HEAD']);
const dirtyBefore = treeStatus(root).trim().length > 0;
const startedAt = new Date().toISOString();
const dir = createRunDir(root, ['qa', 'runs'], runDirName(startedAt, sha));
const e2eDir = join(dir, 'e2e');
// A free port and no QA_REUSE: the journeys always drive a fresh server built from this commit, never an instance
// someone left running, and two worktrees can verify at once (P2 review #5, #11).
const freePort = () => new Promise<number>((resolve, reject) => {
  const srv = createServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = srv.address() as { port: number };
    srv.close(() => resolve(port));
  });
});
const { QA_REUSE: _reuse, QA_CHECKS_OUT: _outer, ...inherited } = process.env;
const env = { ...inherited, QA_E2E_OUT: e2eDir, QA_PORT: String(await freePort()) };
// Only the checks step records check executions, so a test that runs the checks again cannot write over them.
const checksFile = join(dir, 'checks.json');
const envFor = (step: string) => (step === 'checks' ? { ...env, QA_CHECKS_OUT: checksFile } : env);
// A negative probe can stop after its designated step actually fails. A passing run always executes everything.
const ran: Step[] = [];
for (const s of VERIFY_STEPS) {
  const caught = ran.some(r => r.name === process.env.QA_SEED_STEP && r.status === 'fail');
  ran.push(caught ? { ...s, status: 'skip', durationMs: 0, output: 'Seed failure already observed' } : runStep(root, envFor(s.name), s));
}
// Sampled again after the steps: a step that rewrites a tracked file makes the run unfit as evidence (review #14).
const dirty = dirtyBefore || treeStatus(root).trim().length > 0;

const e2eJson = join(e2eDir, 'e2e.json');
const playwright = existsSync(e2eJson) ? JSON.parse(readFileSync(e2eJson, 'utf8')) : undefined;
const journeys = journeysFrom(playwright, dir);
// The e2e step passes only if every journey passed and every journey in the verification map ran (P2 review #2).
const gaps = journeyGaps(journeys, featureIds(readFileSync(join(root, MAP_PATH), 'utf8')));
const tests = resultFiles.filter(existsSync).flatMap((f) => testRows(JSON.parse(readFileSync(f, 'utf8')), root));
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const executions = existsSync(checksFile) ? JSON.parse(readFileSync(checksFile, 'utf8')) : [];
const proof = correctionsReport(extract(readRepoFiles(root, isCode)), tests, executions);
writeNoFollow(join(dir, 'corrections.json'), JSON.stringify(proof, null, 2));
const problems = [...proof.problems, ...resultFiles.filter(f => !existsSync(f)).map(f => 'missing ' + f)];
const recipes = parse(read('qa/feature-map.yaml')).journeys;
const specs = recipes.map((r: { spec: string }) => r.spec);
gaps.push(...stepGaps(specs, playwright, path => existsSync(join(root, path)) ? read(path) : undefined));
gaps.push(...caseGaps(recipes, journeys, p => existsSync(join(dir, p))));
const steps = ran.map((s): Step => {
  if (s.status === 'skip') return s;
  const issues = s.name === 'e2e' ? gaps : s.name === 'test' ? problems : [];
  return issues.length ? { ...s, status: 'fail', output: [s.output, ...issues].join('\n') } : s;
});
const report = buildReport({ sha, dirty, startedAt, steps, journeys });
resultFiles.forEach((f) => rmSync(f, { force: true }));
writeNoFollow(join(dir, 'tests.json'), `${JSON.stringify(tests, null, 1)}\n`);
writeNoFollow(join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
writeNoFollow(join(dir, 'report.md'), renderMarkdown(report));
// Last: binds this run's identity to the exact bytes of the artifacts above, for the report-only trust-loop bridge.
writeReceipt(dir, { sha, dirty, startedAt });
writeNoFollow(join(root, 'qa', 'runs', 'latest'), `${dir}\n`);
process.stdout.write(`\n${renderMarkdown({ ...report, steps: report.steps.map((s) => ({ ...s, output: s.status === 'fail' ? s.output : '' })) })}\n${tests.length} tests recorded\nreport: ${dir}/report.md\n`);
process.exit(exitCode(report));
