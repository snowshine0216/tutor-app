import { ON } from '../figures/feature';
import { mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { listAttempts } from '../memory/attempts';
import { linkAttempt, stageFigure } from '../figures/store';
import { png } from '../figures/test-images';
import { openDb } from './db';
import { MIGRATIONS } from './migrations';

// The schema as the previous release left it: migrations 1-8, version 8, real rows in the tables the figure change touches.
const priorDb = (path: string) => {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  MIGRATIONS.slice(0, 8).forEach((sql) => db.exec(sql));
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL); INSERT INTO schema_version VALUES (8)');
  const add = db.prepare(`INSERT INTO attempts (id,ts,day,source,subject,skill,question,student,correct,is_right,err,worksheet_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  add.run('old-1', 10, '2026-12-01', 'homework', 'math', '加法', '8 + 5 =', '12', '13', 0, 'careless', 'w-old');
  add.run('old-2', 20, '2026-12-02', 'homework', 'math', '观察物体', '数一数，有几个正方体？', '2', '4', 0, 'careless', 'w-old2');
  db.prepare("INSERT INTO deleted_attempts (id) VALUES ('old-1')").run();
  db.prepare("INSERT INTO attempt_stats (id, fail_count) VALUES ('old-2', 3)").run();
  db.prepare("INSERT INTO reading_sessions (id, attempt_id) VALUES ('reading-lesson-1', 'old-2')").run();
  return db;
};
const snapshot = (db: DatabaseSync) => JSON.stringify(
  ['attempts', 'deleted_attempts', 'attempt_stats', 'reading_sessions', 'settings'].map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()));

it('figure.history: upgrade from the prior schema keeps every old row untouched and readable, without inventing a figure', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-test-mig-'));
  const path = join(dir, 'tutor.db');
  const old = priorDb(path);
  const before = snapshot(old);
  old.close();

  const db = openDb(path);
  expect(db.prepare('SELECT version FROM schema_version').get()).toEqual({ version: MIGRATIONS.length });
  expect(snapshot(db)).toBe(before);
  const rows = listAttempts(db, ON);
  expect(rows.map((r) => [r.id, r.deleted, r.failCount, r.figure])).toEqual([['old-2', false, 3, undefined], ['old-1', true, 1, undefined]]);
  expect(db.prepare('SELECT count(*) AS n FROM figures').get()).toEqual({ n: 0 });
  expect(db.prepare('SELECT count(*) AS n FROM attempt_figures').get()).toEqual({ n: 0 });
  db.close();
});

it('figure.history: the figure link round-trips and survives a restart (close and reopen the file)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-test-mig-'));
  const path = join(dir, 'tutor.db');
  priorDb(path).close();
  let db = openDb(path);
  const figure = stageFigure(db, dir, { scope: 'w-old2', occ: 1, bytes: png(7), mime: 'image/png' }, new Date());
  linkAttempt(db, 'old-2', { scope: 'w-old2', occ: 1, figure });
  db.close();

  db = openDb(path); // restart: migrate again must be a no-op
  expect(db.prepare('SELECT version FROM schema_version').all()).toHaveLength(1);
  const row = listAttempts(db, ON).find((r) => r.id === 'old-2');
  expect(row?.figure).toEqual({ key: `w-old2|1||${figure.hash}`, available: true, missing: false });
  expect(listAttempts(db, ON).find((r) => r.id === 'old-1')?.figure).toBeUndefined();
  // old rows' ownership is kept: removing the attempt removes its link, never another attempt's
  db.prepare('DELETE FROM attempts WHERE id=?').run('old-2');
  expect(db.prepare('SELECT count(*) AS n FROM attempt_figures').get()).toEqual({ n: 0 });
  db.close();
});
