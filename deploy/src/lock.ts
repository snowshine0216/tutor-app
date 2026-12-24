import { unlinkSync, writeFileSync } from 'node:fs';
import { readText } from './files.ts';
import { lockPath } from './state.ts';
import type { Io } from './types.ts';

export const deployerAlive = (pid: number, cmdlineOf: (pid: number) => string): boolean => {
  const cmd = cmdlineOf(pid);
  return cmd.includes('deployer/src/cli.ts') || cmd.includes('deploy/src/cli.ts')
    || cmd.includes('deployer/src/restore-cli.ts') || cmd.includes('deploy/src/restore-cli.ts');
};

const holder = (io: Io): number | 'stale' | undefined => {
  const text = readText(lockPath(io.layout));
  if (text === undefined) return undefined;
  const pid = Number(text.trim());
  if (!text.trim() || !Number.isInteger(pid)) return 'stale';
  return pid;
};

export const acquireLock = (io: Io): boolean => {
  const pid = holder(io);
  if (typeof pid === 'number' && io.alive(pid) && pid !== io.pid) return false;
  if (pid !== undefined) unlinkSync(lockPath(io.layout));
  try { writeFileSync(lockPath(io.layout), `${io.pid}\n`, { flag: 'wx' }); return true; }
  catch { return false; }
};

export const releaseLock = (io: Io): void => {
  try { unlinkSync(lockPath(io.layout)); } catch { /* already gone */ }
};
