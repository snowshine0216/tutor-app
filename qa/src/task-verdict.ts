// I/O: bind one task to the current verification run, comparison base and task window.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { acceptKinds, judge, type EvidenceFile, type RunReport, type TestRow, type Verdict } from './evidence';
import { taskBlock } from './review-codex';
import { acceptedFor, REGISTRY } from './acceptance';
import { treeStatus } from './tree-status';
import { verificationProof } from './blast/proof-files';
import { taskDiff } from './task-diff';

export type TaskVerdict = { file: EvidenceFile; verdict: Verdict; report?: RunReport; reportFile: string; tests?: TestRow[]; since: string };

export const latestRunDir = (root: string): string => {
  const latest = join(root, 'qa', 'runs', 'latest');
  return existsSync(latest) ? readFileSync(latest, 'utf8').trim() : '';
};

const text = (path: string) => path && existsSync(path) ? readFileSync(path, 'utf8') : undefined;
const readJson = <T>(path: string): T | undefined => { const bytes = text(path); return bytes ? JSON.parse(bytes) as T : undefined; };
export const latestReport = (root: string): RunReport | undefined => { const d = latestRunDir(root); return readJson<RunReport>(d && join(d, 'report.json')); };

const todoEntry = (root: string, task: string) => {
  const dir = join(root, 'tasks');
  const entry = (existsSync(dir) ? readdirSync(dir) : []).filter(f => f.endsWith('.md'))
    .map(f => taskBlock(readFileSync(join(dir, f), 'utf8'), task)).find(Boolean);
  return { found: entry !== undefined, kinds: entry ? acceptKinds(entry) : [] };
};

const runInputs = (root: string, candidate?: string) => {
  const dir = latestRunDir(root);
  const reportFile = dir && join(dir, 'report.json');
  const report = readJson<RunReport>(reportFile);
  const tests = readJson<TestRow[]>(dir && join(dir, 'tests.json'));
  const read = (p: string) => p.startsWith('@run/') ? text(dir && join(dir, p.slice(5))) : text(join(root, p));
  return { reportFile, report, tests, read, verification: report ? verificationProof(root, dir, { candidate }) : undefined };
};

export const taskVerdict = (root: string, task: string, targetSha?: string): TaskVerdict | undefined => {
  const bytes = text(join(root, 'qa', 'evidence', `${task}.yaml`));
  if (!bytes) return undefined;
  const file = parse(bytes) as EvidenceFile;
  if (file.task !== task) throw new Error('Task identity mismatch');
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const run = runInputs(root, targetSha);
  const { since, ...diff } = taskDiff(root, file);
  const verdict = judge({
    ...run, ...diff, file, headSha: targetSha ?? head, treeClean: treeStatus(root).trim() === '',
    accepted: acceptedFor(run.read(REGISTRY) ?? '', task), todo: todoEntry(root, task),
  });
  return { file, verdict, report: run.report, reportFile: run.reportFile, tests: run.tests, since };
};
