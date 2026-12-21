// I/O edge: read a verify run's artifacts as text (hashed and parsed from the same bytes) and write its receipt.
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { writeNoFollow } from './check-contain';
import { ALL_ARTIFACTS, buildReceipt, RECEIPT_FILE, type Artifacts, type Receipt, type RunIdentity } from './check-receipt';

export const readArtifacts = (runDir: string): Artifacts =>
  Object.fromEntries(ALL_ARTIFACTS.map((name) => [name, existsSync(join(runDir, name)) ? readFileSync(join(runDir, name), 'utf8') : null]));

export const readReceiptText = (runDir: string): string | null => {
  const path = join(runDir, RECEIPT_FILE);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
};

export const readReceipt = (runDir: string): Receipt | null => {
  const path = join(runDir, RECEIPT_FILE);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Receipt) : null;
};

export const writeReceipt = (runDir: string, id: Omit<RunIdentity, 'runId'>): void => {
  const receipt = buildReceipt({ ...id, runId: basename(runDir) }, readArtifacts(runDir));
  writeNoFollow(join(runDir, RECEIPT_FILE), `${JSON.stringify(receipt, null, 2)}\n`);
};
