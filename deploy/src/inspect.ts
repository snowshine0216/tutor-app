import { existsSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const requiredTable = (service: string): string =>
  service === 'phoenix.service' ? 'projects' : 'attempts';

const tablesOf = (db: DatabaseSync): string[] =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name);

const openImmutable = (path: string): DatabaseSync => {
  const url = pathToFileURL(path);
  url.searchParams.set('immutable', '1');
  return new DatabaseSync(url, { readOnly: true });
};

const readOpen = (path: string): { tables: string[] } => {
  const db = openImmutable(path);
  try {
    const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    if (row.integrity_check !== 'ok') throw new Error(`database failed integrity_check: ${path}`);
    return { tables: tablesOf(db) };
  } finally { db.close(); }
};

export const inspectDatabase = (path: string): { tables: string[] } => {
  if (!existsSync(path)) throw new Error(`database missing: ${path}`);
  if (statSync(path).size === 0) throw new Error(`database empty: ${path}`);
  try { return readOpen(path); }
  catch (error) {
    if (error instanceof Error && /integrity_check/.test(error.message)) throw error;
    throw new Error(`database failed integrity_check: ${path}`);
  }
};

const refuseWal = (path: string): void => {
  const wal = `${path}-wal`;
  if (existsSync(wal) && statSync(wal).size > 0) throw new Error(`restore refused: backup has a non-empty WAL file`);
};

export const assertBackup = (path: string, service: string): void => {
  refuseWal(path);
  const { tables } = inspectDatabase(path);
  const need = requiredTable(service);
  if (!tables.includes(need)) throw new Error(`restore refused: backup lacks table ${need}`);
};
