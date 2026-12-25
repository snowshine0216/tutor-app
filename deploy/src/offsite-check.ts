import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { inspectDatabase } from './inspect.ts';

const TABLES = ['attempts', 'reading_sessions', 'usage'] as const;

const countRows = (db: DatabaseSync, table: string): number => {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number };
  return row.count;
};

export const checkOffsiteDatabase = (path: string): string[] => {
  const { tables } = inspectDatabase(path);
  for (const table of TABLES) {
    if (!tables.includes(table)) throw new Error(`missing table ${table}`);
  }
  const url = pathToFileURL(path);
  url.searchParams.set('immutable', '1');
  const db = new DatabaseSync(url, { readOnly: true });
  try {
    return ['integrity ok', ...TABLES.map((table) => `${table} ${countRows(db, table)}`)];
  } finally {
    db.close();
  }
};

const isMain = (): boolean => process.argv[1] === fileURLToPath(import.meta.url);

if (isMain()) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: offsite-check.ts <file.sqlite>');
    process.exit(2);
  }
  try {
    for (const line of checkOffsiteDatabase(file)) console.log(line);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'check failed');
    process.exit(1);
  }
}
