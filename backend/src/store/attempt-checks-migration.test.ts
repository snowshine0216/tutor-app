import { expect, it } from 'vitest';
import { OFF } from '../figures/feature';
import { listAttempts, saveAttempts, toAttempt } from '../memory/attempts';
import { latestHomework } from '../memory/summary';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from './db';
import { MIGRATIONS } from './migrations';

const WS = 'cccccccccccccccc';
const base = { source: 'homework' as const, subject: 'math' as const, skill: '加法', student: '1', correct: '2', right: false, err: 'careless', worksheetId: WS };

const openStep20Db = () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON; CREATE TABLE schema_version (version INTEGER NOT NULL)');
  MIGRATIONS.slice(0, 20).forEach((sql) => db.exec(sql));
  db.exec('INSERT INTO schema_version VALUES (20)');
  return db;
};

const verifyUpgrade = (db: ReturnType<typeof openStep20Db>) => {
  migrate(db);
  migrate(db);
  expect(db.prepare('SELECT version FROM schema_version').get()).toEqual({ version: MIGRATIONS.length });
  expect(db.prepare('SELECT COUNT(*) AS n FROM attempts').get()).toEqual({ n: 3 });
  expect(db.prepare('SELECT COUNT(*) AS n FROM attempt_checks').get()).toEqual({ n: 0 });
  // c1-b (hidden under old ts rule because c1-refreshed had a newer ts) shows again; c1-a is superseded by c1-refreshed.
  expect(latestHomework(listAttempts(db, OFF)).map((r) => r.id).sort()).toEqual(['c1-b', 'c1-refreshed']);
  db.exec('UPDATE attempt_stats SET fail_count = 2;');
  db.prepare('INSERT OR REPLACE INTO attempt_stats (id, fail_count) VALUES (?, 2), (?, 2)').run('c1-a', 'c1-b');
  expect(latestHomework(listAttempts(db, OFF)).map((r) => r.id).sort()).toEqual(['c1-b', 'c1-refreshed']);
};

it('SHEET: upgrading a step 20 database with refreshed rows keeps all data, reveals hidden siblings and is idempotent', { meta: { guards: ['R398.12'] } }, () => {
  const db = openStep20Db();
  try {
    saveAttempts(db, [
      toAttempt({ ...base, question: '1 + 1 =' }, new Date(2026, 11, 10, 10), 'c1-a'),
      toAttempt({ ...base, question: '2 + 2 =' }, new Date(2026, 11, 10, 10), 'c1-b'),
      { ...toAttempt({ ...base, question: '1 + 1 =' }, new Date(2026, 11, 11, 10), 'c1-refreshed'), failCount: 2 },
    ]);
    verifyUpgrade(db);
  } finally { db.close(); }
});
