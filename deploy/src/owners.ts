import { existsSync, lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export const cleanRelease = (dest: string, keep: readonly string[]): void => {
  if (keep.includes(dest)) return;
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
};

export const chownTree = (path: string, spec: string, chown: (path: string, spec: string) => void): void => {
  if (!existsSync(path)) return;
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) return;
  chown(path, spec);
  if (!stat.isDirectory()) return;
  readdirSync(path).forEach((name) => chownTree(join(path, name), spec, chown));
};

export const chmodTree = (path: string, dirMode: number, fileMode: number, chmod: (path: string, mode: number) => void): void => {
  if (!existsSync(path)) return;
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) return;
  chmod(path, stat.isDirectory() ? dirMode : fileMode);
  if (!stat.isDirectory()) return;
  readdirSync(path).forEach((name) => chmodTree(join(path, name), dirMode, fileMode, chmod));
};

export const giveRelease = (
  path: string,
  spec: string,
  run: (argv: readonly string[]) => { status: number; stdout: string; stderr: string },
): void => {
  const owned = run(['chown', '-Rh', spec, path]);
  if (owned.status !== 0) throw new Error(`chown failed: ${path}`);
  const mode = run(['chmod', '-R', 'u=rwX,go=rX', path]);
  if (mode.status !== 0) throw new Error(`chmod failed: ${path}`);
};
