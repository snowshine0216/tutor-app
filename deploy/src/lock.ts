import { unlinkSync, writeFileSync } from 'node:fs';
import { readText } from './files.ts';
import { lockPath } from './state.ts';
import type { Io } from './types.ts';

const holder = (io: Io): number | undefined => {
  const text = readText(lockPath(io.layout));
  if (!text) return undefined;
  const pid = Number(text.trim());
  return Number.isInteger(pid) ? pid : undefined;
};

export const acquireLock = (io: Io): boolean => {
  const pid = holder(io);
  if (pid !== undefined && io.alive(pid) && pid !== io.pid) return false;
  if (pid !== undefined) unlinkSync(lockPath(io.layout));
  try { writeFileSync(lockPath(io.layout), `${io.pid}\n`, { flag: 'wx' }); return true; }
  catch { return false; }
};

export const releaseLock = (io: Io): void => {
  try { unlinkSync(lockPath(io.layout)); } catch { /* already gone */ }
};
