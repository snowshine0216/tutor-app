// I/O edge shared by the check runner and the C10 baseline generator: the tracked or new (not ignored) files of a checkout.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BaseSnapshot, SourceFile } from './types';

export const repoRoot = (cwd?: string): string => spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' }).stdout.trim();

const gitBytes = (root: string, args: string[], input?: string) =>
  spawnSync('git', args, { cwd: root, input, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1' }, maxBuffer: 512 * 1024 * 1024 });

type Read = { at: number; texts: (string | undefined)[] };
// One `<oid> <type> <size>\n<bytes>\n` record of `cat-file --batch`; a missing object has a header line only.
const record = (out: Buffer) => ({ at, texts }: Read): Read => {
  const eol = out.indexOf(10, at);
  const [, type, size] = /^\S+ (\w+) (\d+)$/.exec(out.toString('utf8', at, eol)) ?? [];
  if (eol < 0 || !size) return { at: eol < 0 ? out.length : eol + 1, texts: [...texts, undefined] };
  const end = eol + 1 + Number(size);
  return { at: end + 1, texts: [...texts, type === 'blob' ? out.toString('utf8', eol + 1, end) : undefined] };
};

/** The blobs named by `specs` (object ids, `rev:path` or `:path`), read by one git process. */
export const readBlobs = (root: string, specs: readonly string[]): (string | undefined)[] => {
  const r = gitBytes(root, ['cat-file', '--batch'], specs.map((s) => `${s}\n`).join(''));
  if (r.status !== 0) throw new Error('git cat-file failed');
  const next = record(r.stdout);
  return specs.reduce<Read>((read) => next(read), { at: 0, texts: [] }).texts;
};

/** Every accepted file of a commit, including the ones the checkout no longer has. */
export const readTree = (root: string, rev: string, accept: (path: string) => boolean): SourceFile[] => {
  const r = gitBytes(root, ['ls-tree', '-r', '-z', '--full-tree', rev]);
  if (r.status !== 0) throw new Error(`git ls-tree ${rev} failed`);
  const entries = r.stdout.toString('utf8').split('\0').flatMap((line) => {
    const [, oid, path] = /^\d+ blob (\w+)\t([\s\S]+)$/.exec(line) ?? [];
    return path && accept(path) ? [{ oid, path }] : [];
  });
  const texts = readBlobs(root, entries.map((e) => e.oid));
  return entries.map(({ path }, i) => ({ path, text: texts[i]! }));
};

export const mergeBase = (root: string, a: string, b: string): string | undefined => {
  const r = spawnSync('git', ['merge-base', a, b], { cwd: root, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() || undefined : undefined;
};

// Only Git supplies the reviewed snapshot. A missing revision fails closed in C5 and C10.
export const readBaseTree = (root: string, accept: (path: string) => boolean, head = 'HEAD') => {
  const rev = mergeBase(root, head, 'refs/remotes/origin/main');
  return rev ? { rev, tree: readTree(root, rev, accept) } : undefined;
};

export const readRepoFiles = (root: string, accept: (path: string) => boolean): SourceFile[] =>
  spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .stdout.split('\0').filter((p) => p && accept(p)).flatMap((path) => {
      try { return [{ path, text: readFileSync(join(root, path), 'utf8') }]; } catch { return []; } // deleted in the working tree
    });
