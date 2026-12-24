import { backup, DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import { inspectDatabase } from './inspect.ts';

export const checkIntegrity = (path: string): boolean => {
  try { inspectDatabase(path); return true; } catch { return false; }
};

const refuseEmpty = (source: string): void => {
  if (!existsSync(source)) throw new Error(`backup source missing: ${source}`);
  if (statSync(source).size === 0) throw new Error(`backup source empty: ${source}`);
};

const dropPartial = (partial: string): void => {
  try { unlinkSync(partial); } catch { /* none */ }
};

export const backupDatabase = async (source: string, dest: string): Promise<void> => {
  refuseEmpty(source);
  const partial = `${dest}.partial`;
  const db = new DatabaseSync(source);
  try { await backup(db, partial); }
  catch (error) { db.close(); dropPartial(partial); throw error; }
  db.close();
  if (!checkIntegrity(partial)) { dropPartial(partial); throw new Error(`backup failed integrity_check: ${dest}`); }
  chmodSync(partial, 0o600);
  renameSync(partial, dest);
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
