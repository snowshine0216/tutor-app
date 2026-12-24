import { copyFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SIDECARS = ['-wal', '-shm'] as const;

export const requiredTable = (service: string): string =>
  service === 'phoenix.service' ? 'projects' : 'attempts';

const copyIfPresent = (from: string, to: string): void => {
  if (existsSync(from)) copyFileSync(from, to);
};

const copyForInspect = (path: string, dir: string): string => {
  const dest = join(dir, basename(path));
  copyFileSync(path, dest);
  SIDECARS.forEach((suffix) => copyIfPresent(`${path}${suffix}`, `${dest}${suffix}`));
  return dest;
};

const tablesOf = (db: DatabaseSync): string[] =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name);

export const inspectDatabase = (path: string): { tables: string[] } => {
  if (!existsSync(path)) throw new Error(`database missing: ${path}`);
  if (statSync(path).size === 0) throw new Error(`database empty: ${path}`);
  const dir = mkdtempSync(join(tmpdir(), 'tutor-inspect-'));
  try { return readCopy(copyForInspect(path, dir)); }
  finally { rmSync(dir, { recursive: true, force: true }); }
};

const readCopy = (path: string): { tables: string[] } => {
  try {
    const db = new DatabaseSync(path);
    try {
      const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
      if (row.integrity_check !== 'ok') throw new Error(`database failed integrity_check: ${path}`);
      return { tables: tablesOf(db) };
    } finally { db.close(); }
  } catch (error) {
    if (error instanceof Error && /integrity_check/.test(error.message)) throw error;
    throw new Error(`database failed integrity_check: ${path}`);
  }
};

export const assertBackup = (path: string, service: string): void => {
  const { tables } = inspectDatabase(path);
  const need = requiredTable(service);
  if (!tables.includes(need)) throw new Error(`restore refused: backup lacks table ${need}`);
};
