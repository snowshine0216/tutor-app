// I/O: load qa/evidence/<task>.yaml, the latest verify run and the task's diff, then judge. Shared by verify:done and merge:safe.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { readdirSync } from 'node:fs';
import { acceptKinds, judge, type EvidenceFile, type RunReport, type TestRow, type Verdict } from './evidence';
import { taskBlock } from './review-codex';
import { diffLines } from './hooks/staged';
import { acceptedFor, REGISTRY, isPolicyInput } from './acceptance';
import { taskCommits } from './task-window';
import { treeStatus } from './tree-status';

export type TaskVerdict = { file: EvidenceFile; verdict: Verdict; report?: RunReport; reportFile: string; tests?: TestRow[]; since: string };

const lines = (text: string) => text.split('\n').filter(Boolean);

export const latestRunDir = (root: string): string => {
  const latest = join(root, 'qa', 'runs', 'latest');
  return existsSync(latest) ? readFileSync(latest, 'utf8').trim() : '';
};

const readJson = <T>(p: string): T | undefined => (p && existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : undefined);
export const latestReport = (root: string): RunReport | undefined => { const d = latestRunDir(root); return readJson<RunReport>(d && join(d, 'report.json')); };

export const taskVerdict = (root: string, task: string, targetSha?: string): TaskVerdict | undefined => {
  const run = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const git = (...args: string[]) => run(...args).stdout.trim();
  const runDir = latestRunDir(root);
  // "@run/…" names an artifact of the latest verify run (screenshots, videos and eval reports are git-ignored).
  const resolvePath = (p: string) => (p.startsWith('@run/') ? (runDir ? join(runDir, p.slice(5)) : '') : join(root, p));
  const read = (p: string) => { const full = resolvePath(p); return full && existsSync(full) ? readFileSync(full, 'utf8') : undefined; };

  const evidencePath = join(root, 'qa', 'evidence', `${task}.yaml`);
  if (!existsSync(evidencePath)) return undefined;
  const file = parse(readFileSync(evidencePath, 'utf8')) as EvidenceFile;
  if (file.task !== task) throw new Error('Task identity mismatch');
  const reportFile = runDir && join(runDir, 'report.json');
  const report = readJson<RunReport>(reportFile);
  const tests = readJson<TestRow[]>(runDir && join(runDir, 'tests.json'));

  // The task's diff is its own commits plus the unnamed ones right after them (QD13, task-window.ts); `since:` in
  // the evidence file means everything from there to HEAD. With no commit naming the task, the whole branch counts.
  const base = git('merge-base', 'HEAD', 'origin/main');
  const branch = git('log', '--reverse', '--format=%H%x00%B%x1e', `${base}..HEAD`).split('\x1e').map((r) => r.trim()).filter(Boolean)
    .map((r) => { const [sha, message = ''] = r.split('\0'); return { sha, message }; });
  const shas = file.since ? [] : taskCommits(branch, task);
  const since = file.since ?? (shas.length ? `${shas[0]}^` : base);
  const ranges = shas.length ? shas.map((sha) => [`${sha}^`, sha]) : [[since, 'HEAD']];
  if (!base) throw new Error('Missing origin/main comparison base');
  // Submitted since: or selective task commits must never hide branch-wide policy changes.
  const policyDiff = run('diff', '--name-only', '--no-renames', '-z', base, 'HEAD');
  if (policyDiff.status !== 0) throw new Error('Cannot establish policy diff');
  const taskPaths = [...new Set([
    ...ranges.flatMap(([from, to]) => lines(git('diff', '--name-only', from, to))),
    ...policyDiff.stdout.split('\0').filter(isPolicyInput),
  ])];
  const codeDiffs = ranges.map(([from, to]) => diffLines(run('diff', '-U0', '--no-color', '--no-ext-diff', from, to, '--', '*.ts', '*.tsx').stdout));
  const changedSince = (sha: string) => (run('merge-base', '--is-ancestor', sha, 'HEAD').status === 0 ? lines(git('diff', '--name-only', sha, 'HEAD')) : undefined);

  const todoDir = join(root, 'tasks');
  const entry = (existsSync(todoDir) ? readdirSync(todoDir) : []).filter((f) => f.endsWith('.md'))
    .map((f) => taskBlock(readFileSync(join(todoDir, f), 'utf8'), task)).find(Boolean);
  const todo = { found: entry !== undefined, kinds: entry ? acceptKinds(entry) : [] };

  const verdict = judge({
    accepted: acceptedFor(read(REGISTRY) ?? '', task),
    file, headSha: targetSha ?? git('rev-parse', 'HEAD'), treeClean: treeStatus(root).trim() === '', report, tests,
    taskPaths, taskLines: codeDiffs.flatMap((d) => [...d.added, ...d.removed]), changedSince, read, todo,
  });
  return { file, verdict, report, reportFile, tests, since };
};
