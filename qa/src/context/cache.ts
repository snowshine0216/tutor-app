// Delivery records (T107 review #14, N12): one file per key in a private per-user directory, claimed exclusively.
// A directory that is not ours, is a symlink or is group/world-writable is refused (callers fail open, nothing is written).
import { createHash } from 'node:crypto';
import { closeSync, constants, lstatSync, mkdirSync, openSync, unlinkSync, writeSync } from 'node:fs';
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

/** Creates the record file itself with O_EXCL (never following a link): true for the one creator, false if it already exists. */
const create = (path: string): boolean => {
  try {
    const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { writeSync(fd, 'delivered\n'); } finally { closeSync(fd); }
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw e;
  }
};

/**
 * Claims the delivery of `key`: exactly one caller, across processes, gets `true` (and must deliver); every other gets `false`
 * (and allows silently). Something that is not a regular file at the record path (a planted symlink) is not a delivery: it is
 * replaced once, then claimed the same way.
 */
export const claimRecord = (dir: string, key: string): boolean => {
  const path = join(privateDir(dir), fileName(key));
  if (create(path)) return true;
  if (lstatSync(path, { throwIfNoEntry: false })?.isFile()) return false;
  unlinkSync(path);
  return create(path);
};
