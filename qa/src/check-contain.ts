// I/O edge guards: adapter-supplied paths and run folders must stay inside the repository and are never followed through symlinks.
import { lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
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

// Never follows a pre-existing symlink: the run folder is created fresh or must already be a real directory.
export const createRunDir = (runsRoot: string, name: string): string => {
  mkdirSync(runsRoot, { recursive: true });
  const dir = join(runsRoot, name);
  try {
    const info = lstatSync(dir);
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error(`run folder ${dir} is a symbolic link or not a directory`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    mkdirSync(dir);
  }
  return dir;
};
