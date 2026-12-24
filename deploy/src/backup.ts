import { backup, DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

export const checkIntegrity = (path: string): boolean => {
  const db = new DatabaseSync(path);
  const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
  db.close();
  return row.integrity_check === 'ok';
};

export const backupDatabase = async (source: string, dest: string): Promise<void> => {
  if (!existsSync(source)) throw new Error(`backup source missing: ${source}`);
  const db = new DatabaseSync(source);
  try { await backup(db, dest); } finally { db.close(); }
  if (!checkIntegrity(dest)) throw new Error(`backup failed integrity_check: ${dest}`);
};

const stamp = (now: Date): string => now.toISOString().replace(/[:.]/g, '');

export const pruneOldBackups = (folder: string, days: number, now: Date): void => {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  readdirSync(folder).filter((name) => name.endsWith('.sqlite')).forEach((name) => {
    const path = join(folder, name);
    if (statSync(path).mtimeMs < cutoff) unlinkSync(path);
  });
};

export const backupAndPrune = async (input: { source: string; folder: string; days: number; now: Date }): Promise<string> => {
  mkdirSync(input.folder, { recursive: true });
  const dest = join(input.folder, `tutor-${stamp(input.now)}.sqlite`);
  await backupDatabase(input.source, dest);
  pruneOldBackups(input.folder, input.days, input.now);
  return dest;
};
