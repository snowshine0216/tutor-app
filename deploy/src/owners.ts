import { existsSync, mkdirSync, rmSync } from 'node:fs';

export const cleanRelease = (dest: string, keep: readonly string[]): void => {
  if (keep.includes(dest)) return;
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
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
