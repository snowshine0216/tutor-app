import { chmodSync, chownSync, copyFileSync, existsSync, mkdirSync, openSync, closeSync, fsyncSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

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

const metaOf = (path: string): { mode: number; uid: number; gid: number } => {
  if (existsSync(path)) {
    const st = statSync(path);
    return { mode: st.mode & 0o777, uid: st.uid, gid: st.gid };
  }
  const folder = statSync(dirname(path));
  return { mode: 0o600, uid: folder.uid, gid: folder.gid };
};

const writeRestored = (liveDb: string, backupFile: string, meta: { mode: number; uid: number; gid: number }): void => {
  const tmp = `${liveDb}.restore`;
  copyFileSync(backupFile, tmp);
  chmodSync(tmp, meta.mode);
  try { chownSync(tmp, meta.uid, meta.gid); } catch { /* same owner on this Mac */ }
  const fd = openSync(tmp, 'r');
  fsyncSync(fd);
  closeSync(fd);
  renameSync(tmp, liveDb);
};

export const restoreDatabase = (liveDb: string, backupFile: string, asideDir: string): void => {
  const meta = metaOf(liveDb);
  moveAside(liveDb, uniqueAside(asideDir));
  writeRestored(liveDb, backupFile, meta);
  SIDECARS.slice(1).forEach((suffix) => { try { unlinkSync(`${liveDb}${suffix}`); } catch { /* none */ } });
};
