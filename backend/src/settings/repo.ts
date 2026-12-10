import type { Db } from '../store/db';
import { fromStored, type Settings } from './schema';

export const loadSettings = (db: Db): Settings => {
  const row = db.prepare('SELECT json FROM settings WHERE id = 1').get() as { json: string } | undefined;
  if (!row) return fromStored(null);
  try { return fromStored(JSON.parse(row.json)); } catch { return fromStored(null); }
};

export const saveSettings = (db: Db, s: Settings): void => {
  db.prepare('INSERT INTO settings (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(JSON.stringify(s));
};
