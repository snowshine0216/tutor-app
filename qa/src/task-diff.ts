import { spawnSync } from 'node:child_process';
import { isPolicyInput } from './acceptance';
import type { EvidenceFile } from './evidence-types';
import { diffLines } from './hooks/staged';
import { taskCommits } from './task-window';

const lines = (text: string) => text.split('\n').filter(Boolean);
const runner = (root: string) => (...args: string[]) =>
  spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
type Run = ReturnType<typeof runner>;
const checked = (run: Run, ...args: string[]) => {
  const result = run(...args);
  if (result.status !== 0) throw new Error('Cannot establish task diff: git ' + args[0]);
  return result.stdout;
};

// The task's own commits plus following unnamed commits, unless the evidence specifies a complete range.
const taskRanges = (run: Run, file: EvidenceFile, base: string) => {
  const branch = checked(run, 'log', '--reverse', '--format=%H%x00%B%x1e', `${base}..HEAD`).split('\x1e').map(r => r.trim())
    .filter(Boolean).map(r => { const [sha, message = ''] = r.split('\0'); return { sha, message }; });
  const shas = file.since ? [] : taskCommits(branch, file.task);
  const since = file.since ?? (shas.length ? `${shas[0]}^` : base);
  return { since, ranges: shas.length ? shas.map(sha => [`${sha}^`, sha]) : [[since, 'HEAD']] };
};

export const taskDiff = (root: string, file: EvidenceFile) => {
  const run = runner(root);
  const base = checked(run, 'merge-base', 'HEAD', 'refs/remotes/origin/main').trim();
  if (!base) throw new Error('Missing origin/main comparison base');
  const { since, ranges } = taskRanges(run, file, base);
  // The submitted range cannot hide policy changes elsewhere on the branch.
  const policy = checked(run, 'diff', '--name-only', '--no-renames', '-z', base, 'HEAD').split('\0').filter(isPolicyInput);
  const taskPaths = [...new Set([...ranges.flatMap(range => lines(checked(run, 'diff', '--name-only', ...range))), ...policy])];
  const codeDiffs = ranges.map(range => diffLines(checked(run, 'diff', '-U0', '--no-color', '--no-ext-diff', ...range, '--', '*.ts', '*.tsx')));
  const changedSince = (sha: string) => run('merge-base', '--is-ancestor', sha, 'HEAD').status === 0
    ? lines(checked(run, 'diff', '--name-only', sha, 'HEAD')) : undefined;
  return { since, taskPaths, taskLines: codeDiffs.flatMap(d => [...d.added, ...d.removed]), changedSince };
};
