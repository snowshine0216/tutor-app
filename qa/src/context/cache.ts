// Delivery records (T107 review #14, N12, R231): one file per key in a private per-user directory, claimed exclusively.
// A record is written to a private file first and then linked or renamed into place, so it is never seen half written (R231).
// A directory that is not ours, is a symlink or is group/world-writable is refused (callers fail open, nothing is written).
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, linkSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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

/** True for a complete pending record within its 30 s lease. */
const isLive = (text: string): boolean => {
  const pending = /^pending ([1-9]\d*) (\d+)\n$/.exec(text);
  if (!pending) return false;
  const age = Date.now() - Number(pending[2]);
  return age >= 0 && age <= 30_000;
};

export const recordState = (dir: string, key: string, digest: string) => {
  const text = contents(pathFor(dir, key));
  if (text === `delivered ${digest}\n`) return 'delivered';
  return isLive(text) ? 'pending' : 'absent';
};

/** Writes `text` to a new private file beside `path`, hands it to `place`, and always removes what is left of it (R231). */
const viaTemp = (path: string, text: string, place: (temp: string) => void): void => {
  const temp = `${path}.${randomUUID()}`;
  try {
    const fd = openSync(temp, exclusive, 0o600);
    try { writeFileSync(fd, text); } finally { closeSync(fd); }
    place(temp);
  } finally { rmSync(temp, { force: true }); }
};

/** Creates `path` with its full content, or returns false when it already exists. */
const publish = (path: string, text: string): boolean => {
  try {
    viaTemp(path, text, (temp) => linkSync(temp, path));
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw e;
  }
};

const replace = (path: string, text: string): void => viaTemp(path, text, (temp) => renameSync(temp, path));

/** A lock whose holder died is taken over after the lease: a second brief is better than one never delivered. */
const takeLock = (lock: string, text: string): boolean => {
  if (publish(lock, text)) return true;
  if (isLive(contents(lock))) return false;
  rmSync(lock, { force: true });
  return publish(lock, text);
};

/** Replaces a reclaimable record under its lock, looking again first: another process may have just reclaimed it. */
const reclaim = (path: string, pending: string, stillAbsent: () => boolean): boolean => {
  const lock = `${path}.lock`;
  if (!takeLock(lock, pending)) return false;
  try {
    if (!stillAbsent()) return false;
    replace(path, pending);
    return true;
  } finally { rmSync(lock, { force: true }); }
};

export const claimRecord = (dir: string, key: string, digest = key): boolean => {
  const path = pathFor(dir, key);
  const pending = `pending ${process.pid} ${Date.now()}\n`;
  if (!lstatSync(path, { throwIfNoEntry: false })) return publish(path, pending);
  const absent = () => recordState(dir, key, digest) === 'absent';
  return absent() && reclaim(path, pending, absent);
};

export const markDelivered = (dir: string, key: string, digest: string): void =>
  replace(pathFor(dir, key), `delivered ${digest}\n`);
