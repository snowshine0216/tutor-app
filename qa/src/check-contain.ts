// I/O edge guards: adapter-supplied paths and run folders must stay inside the repository and are never followed through symlinks.
import { lstatSync, mkdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, sep } from 'node:path';
import type { ModelDecl } from './check-model';

export const repoRelativeProblem = (path: string): string | null => {
  const bad = !path || isAbsolute(path) || /^[A-Za-z]:/.test(path) || path.includes('\0') || path.split(/[\\/]/).includes('..');
  return bad ? `path ${JSON.stringify(path)} is not a repo-relative path without ..` : null;
};

type Read = { bytes: Uint8Array | null; problem?: string };

const readRegular = (root: string, rel: string): Read => {
  const full = join(root, rel);
  let info;
  try { info = lstatSync(full); } catch { return { bytes: null }; }
  if (!info.isFile()) return { bytes: null, problem: `model file ${rel} is not a regular file (symlink or directory)` };
  const real = realpathSync(full);
  if (!real.startsWith(realpathSync(root) + sep)) return { bytes: null, problem: `model file ${rel} resolves outside the repository` };
  return { bytes: readFileSync(real) };
};

export const readContained = (root: string, rel: string): Read => {
  const bad = repoRelativeProblem(rel);
  return bad ? { bytes: null, problem: `model file ${bad}` } : readRegular(root, rel);
};

export const containedModelFiles = (root: string, models: Record<string, ModelDecl>) => {
  const files = [...new Set(Object.values(models).flatMap((m) => m.files))];
  const reads = new Map(files.map((f) => [f, readContained(root, f)]));
  return {
    read: (path: string): Uint8Array | null => reads.get(path)?.bytes ?? null,
    problems: [...reads.values()].flatMap((r) => (r.problem ? [r.problem] : [])),
  };
};

const lstatOrNull = (path: string) => { try { return lstatSync(path); } catch { return null; } };

// One path component: absent -> create it (non-recursive); present -> must be a real directory inside the real repository root.
const ensureDir = (realRoot: string, path: string): void => {
  const info = lstatOrNull(path);
  if (!info) { mkdirSync(path); return; }
  if (info.isSymbolicLink() || !info.isDirectory()) throw new Error(`${path} is a symbolic link or not a directory; refusing to create run files through it`);
  if (!realpathSync(path).startsWith(realRoot)) throw new Error(`${path} resolves outside the repository`);
};

// Validates every ancestor from the repo root before creating anything, then creates the run folder exclusively.
export const createRunDir = (root: string, segments: readonly string[], name: string): string => {
  const realRoot = realpathSync(root);
  const parent = segments.reduce((dir, seg) => { const next = join(dir, seg); ensureDir(realRoot, next); return next; }, root);
  const dir = join(parent, name);
  if (lstatOrNull(dir)) throw new Error(`run folder ${dir} already exists (symbolic link or directory); runs are created exclusively`);
  mkdirSync(dir);
  return dir;
};

// Exclusive create (wx) after removing only an earlier regular file: a symlink at the destination is never followed.
export const writeNoFollow = (path: string, text: string): void => {
  const info = lstatOrNull(path);
  if (info && !info.isFile()) throw new Error(`${path} is a symbolic link or not a regular file; refusing to write through it`);
  if (info) unlinkSync(path);
  writeFileSync(path, text, { flag: 'wx' });
};
