// Delivery records (T107 review #14): one file per key in a private per-user directory, written atomically.
// A directory that is not ours, is a symlink or is group/world-writable is refused (callers fail open, nothing is written).
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, constants, lstatSync, mkdirSync, openSync, renameSync, unlinkSync, writeSync } from 'node:fs';
import { join } from 'node:path';

const GROUP_WORLD_WRITE = 0o022;

const fileName = (key: string) => `${createHash('sha256').update(key).digest('hex')}.rec`;
const uid = () => (process.getuid ? process.getuid() : -1);

/** Throws unless `dir` is a real directory owned by this user that nobody else can write to; creates it 0700 when absent. */
export const privateDir = (dir: string): string => {
  if (!lstatSync(dir, { throwIfNoEntry: false })) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = lstatSync(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`context cache ${dir} is a symlink or not a directory`);
  if (st.uid !== uid()) throw new Error(`context cache ${dir} is not owned by this user`);
  if (st.mode & GROUP_WORLD_WRITE) throw new Error(`context cache ${dir} is group or world writable`);
  return dir;
};

/** True only for a regular file we wrote: a symlink at the record path never counts. */
export const hasRecord = (dir: string, key: string): boolean =>
  lstatSync(join(privateDir(dir), fileName(key)), { throwIfNoEntry: false })?.isFile() === true;

/** Temp file created with O_EXCL, then renamed over the record (rename replaces a symlink, it never follows one). */
export const writeRecord = (dir: string, key: string): void => {
  const final = join(privateDir(dir), fileName(key));
  const tmp = `${final}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { writeSync(fd, 'delivered\n'); closeSync(fd); renameSync(tmp, final); } catch (e) { try { unlinkSync(tmp); } catch { /* gone */ } throw e; }
};
