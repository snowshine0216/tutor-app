import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { readText } from './files.ts';

export const offsiteAlive = (pid: number, cmdlineOf: (pid: number) => string): boolean => {
  const cmd = cmdlineOf(pid);
  return cmd.includes('deployer/src/offsite-cli.ts') || cmd.includes('deploy/src/offsite-cli.ts');
};

const holderOf = (lockFile: string): number | 'stale' | undefined => {
  const text = readText(lockFile);
  if (text === undefined) return undefined;
  const trimmed = text.trim();
  const pid = Number(trimmed);
  if (!trimmed || !Number.isInteger(pid)) return 'stale';
  return pid;
};

export const acquireOffsiteLock = (
  lockFile: string,
  pid: number,
  alive: (pid: number) => boolean,
): boolean => {
  mkdirSync(dirname(lockFile), { recursive: true, mode: 0o755 });
  const holder = holderOf(lockFile);
  if (typeof holder === 'number' && alive(holder) && holder !== pid) return false;
  if (holder !== undefined) unlinkSync(lockFile);
  try { writeFileSync(lockFile, `${pid}\n`, { flag: 'wx', mode: 0o600 }); return true; }
  catch { return false; }
};

export const releaseOffsiteLock = (lockFile: string): void => {
  try { unlinkSync(lockFile); } catch { /* already gone */ }
};
