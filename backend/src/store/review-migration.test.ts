import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { migrate } from './db';
import { MIGRATIONS } from './migrations';

const legacy = () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE schema_version(version INTEGER); INSERT INTO schema_version VALUES(12)');
  MIGRATIONS.slice(0, 12).forEach(sql => db.exec(sql));
  db.exec(`INSERT INTO attempts(id,ts,day,source,subject,skill,question,student,correct,is_right,err) VALUES
    ('reading-A-1',123,'2026-12-22','homework','english','read','A','x','y',0,'review'),
    ('reading-B-1',456,'2026-12-22','homework','english','read','B','x','y',0,'wrong')`);
  return db;
};

it('migration 13 backfills only manual reviews twice without touching v12 attempts', () => {
  const db = legacy();
  try {
    const rows = () => db.prepare('SELECT * FROM attempts ORDER BY id').all();
    const original = rows();
    for (const pass of [1, 2]) {
      db.exec('UPDATE schema_version SET version=12');
      migrate(db);
      expect(rows(), String(pass)).toEqual(original);
      expect(db.prepare('SELECT * FROM attempt_reviews').all()).toEqual([{ attempt_id: 'reading-A-1', at: '123' }]);
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    }
    db.exec('DELETE FROM attempts');
    expect(db.prepare('SELECT * FROM attempt_reviews').all()).toEqual([]);
  } finally { db.close(); }
});
