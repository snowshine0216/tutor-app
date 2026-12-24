import { constants, existsSync, fchmodSync, fchownSync, mkdirSync, mkdtempSync, openSync, closeSync, fsyncSync, readSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { inspectDatabase } from './inspect.ts';
import { createExclusive, regularStat } from './safe-files.ts';

const SIDECARS = ['', '-wal', '-shm'] as const;

const uniqueAside = (asideDir: string): string => {
  try { mkdirSync(asideDir, { mode: 0o700 }); return asideDir; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    return mkdtempSync(`${asideDir}-`);
  }
};

const moveNamed = (from: string, to: string): void => {
  if (existsSync(from)) renameSync(from, to);
};

const moveAside = (liveDb: string, asideDir: string): void => {
  SIDECARS.forEach((suffix) => moveNamed(`${liveDb}${suffix}`, join(asideDir, `${basename(liveDb)}${suffix}`)));
};

const putBack = (liveDb: string, asideDir: string): void => {
  SIDECARS.forEach((suffix) => moveNamed(join(asideDir, `${basename(liveDb)}${suffix}`), `${liveDb}${suffix}`));
};

const metaOf = (path: string): { mode: number; uid: number; gid: number } => {
  const st = regularStat(path);
  if (st) {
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

const copyTo = (source: string, dest: number): void => {
  const fd = openSync(source, constants.O_RDONLY | constants.O_NOFOLLOW);
  const buffer = Buffer.alloc(64 * 1024);
  try {
    for (let size = readSync(fd, buffer); size > 0; size = readSync(fd, buffer)) {
      writeFileSync(dest, buffer.subarray(0, size));
    }
  } finally { closeSync(fd); }
};

const writeTemp = (liveDb: string, backupFile: string, meta: { mode: number; uid: number; gid: number }): string => {
  const tmp = `${liveDb}.restore`;
  rmSync(tmp, { recursive: true, force: true });
  const fd = createExclusive(tmp);
  try {
    copyTo(backupFile, fd);
    fchmodSync(fd, meta.mode);
    fchownSync(fd, meta.uid, meta.gid);
    fsyncSync(fd);
    inspectDatabase(tmp);
    return tmp;
  } catch (error) {
    dropTemp(tmp);
    throw error;
  } finally { closeSync(fd); }
};

const takeLive = (liveDb: string, tmp: string, aside: string, afterMove?: () => void): void => {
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

const replaceLive = (liveDb: string, tmp: string, asideDir: string, afterMove?: () => void): void => {
  const aside = uniqueAside(asideDir);
  const fd = openSync(aside, constants.O_DIRECTORY | constants.O_NOFOLLOW);
  // Linux deploys can keep using the directory even if its writable parent is changed.
  try { takeLive(liveDb, tmp, process.platform === 'linux' ? `/proc/self/fd/${fd}` : aside, afterMove); }
  finally { closeSync(fd); }
};

export const restoreDatabase = (liveDb: string, backupFile: string, asideDir: string, afterMove?: () => void): void => {
  regularStat(backupFile);
  inspectDatabase(backupFile);
  const tmp = writeTemp(liveDb, backupFile, metaOf(liveDb));
  try { replaceLive(liveDb, tmp, asideDir, afterMove); }
  catch (error) { dropTemp(tmp); throw error; }
};
