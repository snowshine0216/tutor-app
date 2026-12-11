// I/O: load qa/evidence/<task>.yaml, the latest verify run and the task's diff, then judge. Shared by verify:done and merge:safe.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { judge, type EvidenceFile, type RunReport, type TestRow, type Verdict } from './evidence';
import { diffLines } from './hooks/staged';

export type TaskVerdict = { file: EvidenceFile; verdict: Verdict; report?: RunReport; reportFile: string; tests?: TestRow[]; since: string };

const lines = (text: string) => text.split('\n').filter(Boolean);

export const latestRunDir = (root: string): string => {
  const latest = join(root, 'qa', 'runs', 'latest');
  return existsSync(latest) ? readFileSync(latest, 'utf8').trim() : '';
};

const readJson = <T>(p: string): T | undefined => (p && existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : undefined);
export const latestReport = (root: string): RunReport | undefined => { const d = latestRunDir(root); return readJson<RunReport>(d && join(d, 'report.json')); };

export const taskVerdict = (root: string, task: string): TaskVerdict | undefined => {
  const run = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const git = (...args: string[]) => run(...args).stdout.trim();
  const runDir = latestRunDir(root);
  // "@run/…" names an artifact of the latest verify run (screenshots, videos and eval reports are git-ignored).
  const resolvePath = (p: string) => (p.startsWith('@run/') ? (runDir ? join(runDir, p.slice(5)) : '') : join(root, p));
  const read = (p: string) => { const full = resolvePath(p); return full && existsSync(full) ? readFileSync(full, 'utf8') : undefined; };

  const evidencePath = join(root, 'qa', 'evidence', `${task}.yaml`);
  if (!existsSync(evidencePath)) return undefined;
  const file = parse(readFileSync(evidencePath, 'utf8')) as EvidenceFile;
  const reportFile = runDir && join(runDir, 'report.json');
  const report = readJson<RunReport>(reportFile);
  const tests = readJson<TestRow[]>(runDir && join(runDir, 'tests.json'));

  // The task's diff runs from before its first commit (or `since:`) to HEAD, so a later commit without the task id
  // still counts (review #5). With no commit naming the task, the whole branch counts.
  const grep = `--grep=(^|[^0-9A-Za-z])${task}([^0-9A-Za-z]|$)`;
  const firstTaskCommit = lines(git('log', '--reverse', '--format=%H', '-E', grep))[0];
  const ownPaths = [...new Set(lines(git('log', '-E', grep, '--name-only', '--format=')))];
  const since = file.since ?? (firstTaskCommit ? `${firstTaskCommit}^` : git('merge-base', 'HEAD', 'origin/main'));
  const taskPaths = lines(git('diff', '--name-only', since, 'HEAD'));
  const codeDiff = diffLines(run('diff', '-U0', '--no-color', '--no-ext-diff', since, 'HEAD', '--', '*.ts', '*.tsx').stdout);
  const changedSince = (sha: string) => (run('merge-base', '--is-ancestor', sha, 'HEAD').status === 0 ? lines(git('diff', '--name-only', sha, 'HEAD')) : undefined);

  const verdict = judge({
    file, headSha: git('rev-parse', 'HEAD'), treeClean: git('status', '--porcelain') === '', report, tests,
    taskPaths, ownPaths, taskLines: [...codeDiff.added, ...codeDiff.removed], changedSince, read,
  });
  return { file, verdict, report, reportFile, tests, since };
};
