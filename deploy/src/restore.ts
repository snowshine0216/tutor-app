import { copyFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { basename, join } from 'node:path';

const SIDECARS = ['', '-wal', '-shm'] as const;

const moveAside = (liveDb: string, asideDir: string): void => {
  mkdirSync(asideDir, { recursive: true });
  SIDECARS.forEach((suffix) => {
    const path = `${liveDb}${suffix}`;
    if (existsSync(path)) renameSync(path, join(asideDir, `${basename(liveDb)}${suffix}`));
  });
};

export const restoreDatabase = (liveDb: string, backupFile: string, asideDir: string): void => {
  moveAside(liveDb, asideDir);
  copyFileSync(backupFile, liveDb);
};
