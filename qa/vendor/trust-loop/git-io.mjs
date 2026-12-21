// Imperative shell for the CLI: Git reads, native command resolution and isolated execution. No shell interpolation.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const git = (repo, args, { allowFail = false } = {}) => {
  const res = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0 && !allowFail) throw Error(`git ${args.join(' ')} failed: ${res.stderr.trim()}`);
  return res.status === 0 ? res.stdout : null;
};

export const headCommit = (repo) => git(repo, ['rev-parse', 'HEAD']).trim();
export const resolveRev = (repo, rev) => git(repo, ['rev-parse', '--verify', `${rev}^{commit}`]).trim();
export const isClean = (repo) => git(repo, ['status', '--porcelain', '--untracked-files=normal']).trim() === '';
export const readAt = (repo, rev, path) => git(repo, ['show', `${rev}:${path}`], { allowFail: true });

// NUL-separated output keeps non-ASCII, tab and quote characters in paths unquoted.
const parseNameStatusZ = (text) => {
  const parts = text.split('\0');
  const rows = [];
  for (let i = 0; i < parts.length && parts[i];) {
    const code = parts[i];
    const renamed = code[0] === 'R' || code[0] === 'C';
    rows.push(renamed ? { status: code[0], from: parts[i + 1], path: parts[i + 2] } : { status: code[0], path: parts[i + 1] });
    i += renamed ? 3 : 2;
  }
  return rows;
};

// Diff from the merge base so commits that land on base later never count as candidate changes.
// Committed diff for closure; with worktree also staged, unstaged and new non-ignored files during iteration.
export const changedFiles = (repo, base, { worktree = false } = {}) => {
  const from = git(repo, ['merge-base', base, 'HEAD']).trim();
  if (!worktree) return parseNameStatusZ(git(repo, ['diff', '--name-status', '-z', '-M', from, 'HEAD']));
  const tracked = parseNameStatusZ(git(repo, ['diff', '--name-status', '-z', '-M', from]));
  const untracked = git(repo, ['ls-files', '-z', '--others', '--exclude-standard']).split('\0').filter(Boolean).map((path) => ({ status: 'A', path }));
  return [...tracked, ...untracked];
};

// Native command id -> argv. npm scripts first, then Make targets. Unknown ids stay unresolved.
export const resolveNative = (repo, id) => {
  const pkg = join(repo, 'package.json');
  if (existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).scripts?.[id]) return ['npm', 'run', '--silent', id];
  const mk = join(repo, 'Makefile');
  const target = new RegExp(`^${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`, 'm');
  if (existsSync(mk) && target.test(readFileSync(mk, 'utf8'))) return ['make', '-s', id];
  return null;
};

export const execIsolated = (argv, { cwd, env, timeoutMs = 600_000 }) => {
  const home = mkdtempSync(join(tmpdir(), 'trust-loop-home-'));
  const started = Date.now();
  try {
    const res = spawnSync(argv[0], argv.slice(1), {
      cwd, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024,
      env: { PATH: process.env.PATH, LANG: 'C.UTF-8', TMPDIR: tmpdir(), HOME: home, CI: '1', ...env },
    });
    return {
      status: res.status, signal: res.signal ?? null, error: res.error?.code ?? null,
      durationMs: Date.now() - started, stdout: res.stdout ?? '', stderr: res.stderr ?? '',
    };
  } finally { rmSync(home, { recursive: true, force: true }); }
};

// A disposable detached checkout at rev, with candidate files overlaid (for failing-first proofs).
export const withCheckoutAt = (repo, rev, overlay, fn) => {
  const dir = mkdtempSync(join(tmpdir(), 'trust-loop-at-'));
  git(repo, ['worktree', 'add', '--detach', '--force', dir, rev]);
  try {
    for (const path of overlay) {
      const bytes = readAt(repo, 'HEAD', path);
      if (bytes === null) throw Error(`overlay path ${path} absent at HEAD`);
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), bytes);
    }
    return fn(dir);
  } finally {
    git(repo, ['worktree', 'remove', '--force', dir], { allowFail: true });
    rmSync(dir, { recursive: true, force: true });
  }
};
