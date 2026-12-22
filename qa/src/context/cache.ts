// Delivery records (T107 review #14, N12): one file per key in a private per-user directory, claimed exclusively.
// A directory that is not ours, is a symlink or is group/world-writable is refused (callers fail open, nothing is written).
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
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

const pathFor = (dir: string, key: string) => join(privateDir(dir), fileName(key));
const exclusive = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW;

const contents = (path: string): string => {
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return '';
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { return readFileSync(fd, 'utf8'); } finally { closeSync(fd); }
};

export const recordState = (dir: string, key: string, digest: string) => {
  const text = contents(pathFor(dir, key));
  if (text === `delivered ${digest}\n`) return 'delivered';
  const pending = /^pending ([1-9]\d*) (\d+)\n$/.exec(text);
  if (!pending) return 'absent';
  const age = Date.now() - Number(pending[2]);
  return age >= 0 && age <= 30_000 ? 'pending' : 'absent';
};

const create = (path: string, text: string): boolean => {
  try {
    const fd = openSync(path, exclusive, 0o600);
    try { writeFileSync(fd, text); } finally { closeSync(fd); }
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw e;
  }
};

export const claimRecord = (dir: string, key: string, digest = key): boolean => {
  const path = pathFor(dir, key);
  const pending = `pending ${process.pid} ${Date.now()}\n`;
  if (!lstatSync(path, { throwIfNoEntry: false })) return create(path, pending);
  if (recordState(dir, key, digest) !== 'absent') return false;
  unlinkSync(path);
  return create(path, pending);
};

export const markDelivered = (dir: string, key: string, digest: string): void => {
  const path = pathFor(dir, key);
  const temp = `${path}.${randomUUID()}`;
  if (!create(temp, `delivered ${digest}\n`)) throw new Error('context acknowledgement collision');
  try { renameSync(temp, path); } catch (e) { unlinkSync(temp); throw e; }
};
