import { backup, DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';

export const checkIntegrity = (path: string): boolean => {
  try {
    const db = new DatabaseSync(path);
    const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    db.close();
    return row.integrity_check === 'ok';
  } catch { return false; }
};

export const backupDatabase = async (source: string, dest: string): Promise<void> => {
  if (!existsSync(source)) throw new Error(`backup source missing: ${source}`);
  const partial = `${dest}.partial`;
  const db = new DatabaseSync(source);
  try { await backup(db, partial); } finally { db.close(); }
  if (!checkIntegrity(partial)) { unlinkSync(partial); throw new Error(`backup failed integrity_check: ${dest}`); }
  chmodSync(partial, 0o600);
  renameSync(partial, dest);
};

const stamp = (now: Date): string => now.toISOString().replace(/[:.]/g, '');

const prefixOf = (source: string): string => basename(source).replace(/\.sqlite$/, '');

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
  const dest = join(input.folder, `${prefixOf(input.source)}-${stamp(input.now)}.sqlite`);
  await backupDatabase(input.source, dest);
  pruneOldBackups(input.folder, input.days, input.now);
  return dest;
};
