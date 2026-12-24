import { chmodSync, chownSync, copyFileSync, existsSync, mkdirSync, openSync, closeSync, fsyncSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { inspectDatabase } from './inspect.ts';

const SIDECARS = ['', '-wal', '-shm'] as const;

const uniqueAside = (asideDir: string): string => {
  if (!existsSync(asideDir)) return asideDir;
  return `${asideDir}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const moveNamed = (from: string, to: string): void => {
  if (existsSync(from)) renameSync(from, to);
};

const moveAside = (liveDb: string, asideDir: string): void => {
  mkdirSync(asideDir, { recursive: true });
  SIDECARS.forEach((suffix) => moveNamed(`${liveDb}${suffix}`, join(asideDir, `${basename(liveDb)}${suffix}`)));
};

const putBack = (liveDb: string, asideDir: string): void => {
  SIDECARS.forEach((suffix) => moveNamed(join(asideDir, `${basename(liveDb)}${suffix}`), `${liveDb}${suffix}`));
};

const metaOf = (path: string): { mode: number; uid: number; gid: number } => {
  if (existsSync(path)) {
    const st = statSync(path);
    return { mode: st.mode & 0o777, uid: st.uid, gid: st.gid };
  }
  const folder = statSync(dirname(path));
  return { mode: 0o600, uid: folder.uid, gid: folder.gid };
};

const fsyncPath = (path: string): void => {
  const fd = openSync(path, 'r');
  fsyncSync(fd);
  closeSync(fd);
};

const dropTemp = (tmp: string): void => {
  try { unlinkSync(tmp); } catch { /* none */ }
};

const writeTemp = (liveDb: string, backupFile: string, meta: { mode: number; uid: number; gid: number }): string => {
  const tmp = `${liveDb}.restore`;
  try {
    copyFileSync(backupFile, tmp);
    chmodSync(tmp, meta.mode);
    try { chownSync(tmp, meta.uid, meta.gid); } catch { /* same owner on this Mac */ }
    fsyncPath(tmp);
    inspectDatabase(tmp);
    return tmp;
  } catch (error) {
    dropTemp(tmp);
    throw error;
  }
};

const takeLive = (liveDb: string, tmp: string, asideDir: string, afterMove?: () => void): void => {
  const aside = uniqueAside(asideDir);
  try {
    moveAside(liveDb, aside);
    afterMove?.();
    renameSync(tmp, liveDb);
    fsyncPath(dirname(liveDb));
    SIDECARS.slice(1).forEach((suffix) => { try { unlinkSync(`${liveDb}${suffix}`); } catch { /* none */ } });
  } catch (error) {
    putBack(liveDb, aside);
    dropTemp(tmp);
    throw error;
  }
};

export const restoreDatabase = (liveDb: string, backupFile: string, asideDir: string, afterMove?: () => void): void => {
  inspectDatabase(backupFile);
  const tmp = writeTemp(liveDb, backupFile, metaOf(liveDb));
  takeLive(liveDb, tmp, asideDir, afterMove);
};
