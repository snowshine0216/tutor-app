// I/O edge of `npm run verify:done -- T41`: load qa/evidence/T41.yaml, the latest verify run and the task's diff, then judge.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { judge, type EvidenceFile, type RunReport, type TestRow } from './evidence';
import { diffLines } from './hooks/staged';

const task = process.argv[2];
if (!/^T\d+b?$/.test(task ?? '')) { console.error('usage: npm run verify:done -- T<n>'); process.exit(2); }

const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim();
const run = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const git = (...args: string[]) => run(...args).stdout.trim();
const lines = (text: string) => text.split('\n').filter(Boolean);
const latestPath = join(root, 'qa', 'runs', 'latest');
const runDir = existsSync(latestPath) ? readFileSync(latestPath, 'utf8').trim() : '';

// "@run/…" names an artifact of the latest verify run (screenshots, videos and eval reports are git-ignored).
const resolvePath = (p: string) => (p.startsWith('@run/') ? (runDir ? join(runDir, p.slice(5)) : '') : join(root, p));
const read = (p: string) => { const full = resolvePath(p); return full && existsSync(full) ? readFileSync(full, 'utf8') : undefined; };
const readJson = <T>(p: string): T | undefined => (p && existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : undefined);

const evidencePath = join(root, 'qa', 'evidence', `${task}.yaml`);
if (!existsSync(evidencePath)) { console.error(`no evidence file: qa/evidence/${task}.yaml`); process.exit(1); }
const file = parse(readFileSync(evidencePath, 'utf8')) as EvidenceFile;
const reportFile = runDir && join(runDir, 'report.json');
const report = readJson<RunReport>(reportFile);
const tests = readJson<TestRow[]>(runDir && join(runDir, 'tests.json'));

// The task's diff runs from before its first commit (or `since:`) to HEAD, so a later commit without the task id
// still counts (review #5). With no commit naming the task, the whole branch counts.
const firstTaskCommit = lines(git('log', '--reverse', '--format=%H', '-E', `--grep=(^|[^0-9A-Za-z])${task}([^0-9A-Za-z]|$)`))[0];
const since = file.since ?? (firstTaskCommit ? `${firstTaskCommit}^` : git('merge-base', 'HEAD', 'origin/main'));
const taskPaths = lines(git('diff', '--name-only', since, 'HEAD'));
const codeDiff = diffLines(run('diff', '-U0', '--no-color', '--no-ext-diff', since, 'HEAD', '--', '*.ts', '*.tsx').stdout);
const taskLines = [...codeDiff.added, ...codeDiff.removed];
const changedSince = (sha: string) => (run('merge-base', '--is-ancestor', sha, 'HEAD').status === 0 ? lines(git('diff', '--name-only', sha, 'HEAD')) : undefined);

const v = judge({ file, headSha: git('rev-parse', 'HEAD'), treeClean: git('status', '--porcelain') === '', report, tests, taskPaths, taskLines, changedSince, read });

console.log(`# ${task}: ${v.ok ? 'PROVEN' : 'NOT PROVEN'}\n\n| AC | Kind | Evidence |\n|---|---|---|`);
file.acs.forEach((ac) => console.log(`| ${ac.id} ${ac.text} | ${ac.kind} | ${ac.kind === 'human' ? 'for the parent' : ac.evidence.join('<br>')} |`));
if (v.problems.length) console.log(`\nProblems:\n${v.problems.map((p) => `- ${p}`).join('\n')}`);
if (v.forParent.length) console.log(`\nStill for the parent:\n${v.forParent.map((p) => `- ${p}`).join('\n')}`);
if (report) console.log(`\nVerify report: ${reportFile} (commit ${report.sha.slice(0, 7)}, ${tests?.length ?? 0} tests, task diff since ${since.slice(0, 8)})`);
process.exit(v.ok ? 0 : 1);
