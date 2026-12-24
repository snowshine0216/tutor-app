import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const writeNote = (path: string, note: string): void => {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS notes (note TEXT); CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY);');
  db.prepare('INSERT INTO notes (note) VALUES (?)').run(note);
  db.close();
};

export const readNotes = (path: string): string[] => {
  const db = new DatabaseSync(path);
  const rows = db.prepare('SELECT note FROM notes ORDER BY rowid').all() as { note: string }[];
  db.close();
  return rows.map((r) => r.note);
};

export const integrityOk = (path: string): boolean => {
  const db = new DatabaseSync(path);
  const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
  db.close();
  return row.integrity_check === 'ok';
};
