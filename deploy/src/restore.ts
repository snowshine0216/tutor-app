import { chmodSync, copyFileSync, existsSync, mkdirSync, openSync, closeSync, fsyncSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';

const SIDECARS = ['', '-wal', '-shm'] as const;

const uniqueAside = (asideDir: string): string => {
  if (!existsSync(asideDir)) return asideDir;
  return `${asideDir}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const moveAside = (liveDb: string, asideDir: string): void => {
  mkdirSync(asideDir, { recursive: true });
  SIDECARS.forEach((suffix) => {
    const path = `${liveDb}${suffix}`;
    if (existsSync(path)) renameSync(path, join(asideDir, `${basename(liveDb)}${suffix}`));
  });
};

const modeOf = (path: string): number => (existsSync(path) ? statSync(path).mode & 0o777 : 0o600);

const writeRestored = (liveDb: string, backupFile: string, mode: number): void => {
  const tmp = `${liveDb}.restore`;
  copyFileSync(backupFile, tmp);
  chmodSync(tmp, mode);
  const fd = openSync(tmp, 'r');
  fsyncSync(fd);
  closeSync(fd);
  renameSync(tmp, liveDb);
};

export const restoreDatabase = (liveDb: string, backupFile: string, asideDir: string): void => {
  const mode = modeOf(liveDb);
  moveAside(liveDb, uniqueAside(asideDir));
  writeRestored(liveDb, backupFile, mode);
  SIDECARS.slice(1).forEach((suffix) => { try { unlinkSync(`${liveDb}${suffix}`); } catch { /* none */ } });
};
