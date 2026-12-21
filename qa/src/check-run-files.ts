// I/O edge: read a verify run's artifacts as text (hashed and parsed from the same bytes) and write its receipt.
import { existsSync, lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ALL_ARTIFACTS, buildReceipt, RECEIPT_FILE, type Artifacts, type Receipt, type RunIdentity } from './check-receipt';

export const readArtifacts = (runDir: string): Artifacts =>
  Object.fromEntries(ALL_ARTIFACTS.map((name) => [name, existsSync(join(runDir, name)) ? readFileSync(join(runDir, name), 'utf8') : null]));

export const readReceipt = (runDir: string): Receipt | null => {
  const path = join(runDir, RECEIPT_FILE);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Receipt) : null;
};

const lstatOrNull = (path: string) => { try { return lstatSync(path); } catch { return null; } };

// Exclusive create (wx) after removing only an earlier regular receipt: a symlink at the destination is never followed.
const clearEarlierReceipt = (path: string): void => {
  const info = lstatOrNull(path);
  if (!info) return;
  if (!info.isFile()) throw new Error(`${path} is a symbolic link or not a regular file; refusing to write through it`);
  unlinkSync(path);
};

export const writeReceipt = (runDir: string, id: Omit<RunIdentity, 'runId'>): void => {
  const receipt = buildReceipt({ ...id, runId: basename(runDir) }, readArtifacts(runDir));
  const path = join(runDir, RECEIPT_FILE);
  clearEarlierReceipt(path);
  writeFileSync(path, `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx' });
};
