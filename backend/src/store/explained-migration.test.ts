import { DatabaseSync } from 'node:sqlite';
import { expect, it, onTestFinished } from 'vitest';
import { migrate } from './db';
import { MIGRATIONS } from './migrations';

it('migrates an existing database twice while preserving attempts, explanation rows and reading receipts', { meta: { guards: ['R363.9'] } }, () => {
  const db = new DatabaseSync(':memory:');
  onTestFinished(() => db.close());
  db.exec('PRAGMA foreign_keys = ON; CREATE TABLE schema_version (version INTEGER NOT NULL)');
  MIGRATIONS.slice(0, 15).forEach(sql => db.exec(sql));
  db.exec(`INSERT INTO schema_version VALUES (15);
    INSERT INTO attempts (id,ts,day,source,subject,skill,question,student,correct,is_right)
    VALUES ('old',1,'2026-12-01','homework','math','加法','1+1','2','2',1);`);
  migrate(db);
  db.exec(`INSERT INTO explained_questions (id, subject, question, first_at, last_at, count)
    VALUES (1, 'math', '1+1', 1, 2, 2);
    INSERT INTO explained_readings (reading_id,n,question_id) VALUES ('photo',1,1);
    UPDATE schema_version SET version=15;`);
  migrate(db);
  expect(db.prepare('SELECT id FROM attempts').all()).toEqual([{ id: 'old' }]);
  expect(db.prepare('SELECT id, count, first_at, last_at FROM explained_questions').all()).toEqual([{ id: 1, count: 2, first_at: 1, last_at: 2 }]);
  expect(db.prepare('SELECT reading_id,n,question_id FROM explained_readings').all()).toEqual([{ reading_id: 'photo', n: 1, question_id: 1 }]);
});
