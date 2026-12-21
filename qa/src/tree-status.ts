// I/O: the one dirty-tree sample for evidence. It names the untracked mode, so a local `status.showUntrackedFiles=no`
// can never hide a file added after a run, and a failed `git status` is an error, never "clean".
import { spawnSync } from 'node:child_process';

export const treeStatus = (cwd?: string): string => {
  const r = spawnSync('git', ['status', '--porcelain', '--untracked-files=normal'], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git status failed${r.stderr ? `: ${r.stderr.trim()}` : r.error ? `: ${r.error.message}` : ''}`);
  return r.stdout;
};
