import { backup, DatabaseSync } from 'node:sqlite';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { inspectDatabase } from './inspect.ts';
import { regularStat } from './safe-files.ts';

export const checkIntegrity = (path: string): boolean => {
  try { inspectDatabase(path); return true; } catch { return false; }
};

const refuseEmpty = (source: string): void => {
  const stat = regularStat(source);
  if (!stat) throw new Error(`backup source missing: ${source}`);
  if (stat.size === 0) throw new Error(`backup source empty: ${source}`);
  regularStat(`${source}-wal`);
  regularStat(`${source}-shm`);
};

const sqliteCopy = async (source: string, dest: string): Promise<void> => {
  const db = new DatabaseSync(source, { readOnly: true });
  try { await backup(db, dest); }
  finally { db.close(); }
};

export const backupDatabase = async (source: string, dest: string): Promise<void> => {
  refuseEmpty(source);
  const stage = mkdtempSync(join(dirname(dest), '.backup-'));
  const partial = join(stage, 'copy.partial');
  try {
    await sqliteCopy(source, partial);
    if (!checkIntegrity(partial)) throw new Error(`backup failed integrity_check: ${dest}`);
    chmodSync(partial, 0o600);
    renameSync(partial, dest);
  } finally { rmSync(stage, { recursive: true, force: true }); }
};

export const backupStamp = (now: Date): string => now.toISOString().replace(/[:.]/g, '');

export const backupFileName = (source: string, now: Date): string =>
  `${basename(source).replace(/\.sqlite$/, '')}-${backupStamp(now)}.sqlite`;

export const pruneOldBackups = (folder: string, days: number, now: Date): void => {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  readdirSync(folder).filter((name) => name.endsWith('.sqlite')).forEach((name) => {
    const path = join(folder, name);
    if (statSync(path).mtimeMs < cutoff) unlinkSync(path);
  });
};

export const parseDays = (text: string): number => {
  const days = Number(text);
  if (!Number.isFinite(days) || days <= 0) throw new Error('days-to-keep must be a positive number');
  return days;
};

export const backupAndPrune = async (input: { source: string; folder: string; days: number; now: Date }): Promise<string> => {
  if (!Number.isFinite(input.days) || input.days <= 0) throw new Error('days-to-keep must be a positive number');
  mkdirSync(input.folder, { recursive: true });
  const dest = join(input.folder, backupFileName(input.source, input.now));
  await backupDatabase(input.source, dest);
  pruneOldBackups(input.folder, input.days, input.now);
  return dest;
};
