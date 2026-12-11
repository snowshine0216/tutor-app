// I/O edge of `npm run verify:done -- T41`: load qa/evidence/T41.yaml, the latest verify report and the task's commits, then judge.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { judge, type EvidenceFile, type RunReport } from './evidence';

const task = process.argv[2];
if (!/^T\d+$/.test(task ?? '')) { console.error('usage: npm run verify:done -- T<n>'); process.exit(2); }

const git = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim();
const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim();
const latestPath = join(root, 'qa', 'runs', 'latest');
const runDir = existsSync(latestPath) ? readFileSync(latestPath, 'utf8').trim() : '';

// "@run/…" names an artifact of the latest verify run (screenshots, videos and eval reports are git-ignored).
const resolvePath = (p: string) => (p.startsWith('@run/') ? (runDir ? join(runDir, p.slice(5)) : '') : join(root, p));
const read = (p: string) => { const full = resolvePath(p); return full && existsSync(full) ? readFileSync(full, 'utf8') : undefined; };

const evidencePath = join(root, 'qa', 'evidence', `${task}.yaml`);
if (!existsSync(evidencePath)) { console.error(`no evidence file: qa/evidence/${task}.yaml`); process.exit(1); }
const file = parse(readFileSync(evidencePath, 'utf8')) as EvidenceFile;
const reportFile = runDir && join(runDir, 'report.json');
const report = reportFile && existsSync(reportFile) ? (JSON.parse(readFileSync(reportFile, 'utf8')) as RunReport) : undefined;
const taskPaths = [...new Set(git('log', '-E', `--grep=(^|[^0-9A-Za-z])${task}([^0-9]|$)`, '--name-only', '--format=').split('\n').filter(Boolean))];

const v = judge({ file, headSha: git('rev-parse', 'HEAD'), treeClean: git('status', '--porcelain') === '', report, taskPaths, read });

console.log(`# ${task}: ${v.ok ? 'PROVEN' : 'NOT PROVEN'}\n\n| AC | Kind | Evidence |\n|---|---|---|`);
file.acs.forEach((ac) => console.log(`| ${ac.id} ${ac.text} | ${ac.kind} | ${ac.kind === 'human' ? 'for the parent' : ac.evidence.join('<br>')} |`));
if (v.problems.length) console.log(`\nProblems:\n${v.problems.map((p) => `- ${p}`).join('\n')}`);
if (v.forParent.length) console.log(`\nStill for the parent:\n${v.forParent.map((p) => `- ${p}`).join('\n')}`);
if (report) console.log(`\nVerify report: ${reportFile} (commit ${report.sha.slice(0, 7)})`);
process.exit(v.ok ? 0 : 1);
