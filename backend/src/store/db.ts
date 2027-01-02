import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  DEFAULT_KNOWLEDGE_GRADE,
  DEFAULT_KNOWLEDGE_SEMESTER,
  DEFAULT_KNOWLEDGE_TERM,
  KNOWLEDGE_TERMS,
} from '@tutor/shared';
import { MIGRATIONS } from './migrations';

export type Db = DatabaseSync;

const currentVersion = (db: Db): number => {
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
  const row = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined;
  return row?.version ?? 0;
};

const hasColumn = (db: Db, table: string, column: string): boolean =>
  (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).some((c) => c.name === column);

const syncGradeSemester = (db: Db): void => {
  if (!hasColumn(db, 'knowledge_details', 'grade')) {
    db.exec(`ALTER TABLE knowledge_details ADD COLUMN grade TEXT NOT NULL DEFAULT '${DEFAULT_KNOWLEDGE_GRADE}'`);
  }
  if (!hasColumn(db, 'knowledge_details', 'semester')) {
    db.exec(`ALTER TABLE knowledge_details ADD COLUMN semester TEXT NOT NULL DEFAULT '${DEFAULT_KNOWLEDGE_SEMESTER}'`);
  }
  const built = "CASE WHEN semester = '' THEN grade ELSE grade || ' ' || semester END";
  const validTerms = KNOWLEDGE_TERMS.map((t) => `'${t}'`).join(',');
  db.exec(`UPDATE knowledge_details SET
    grade = CASE WHEN instr(term, ' ') > 0 THEN substr(term, 1, instr(term, ' ') - 1) ELSE term END,
    semester = CASE WHEN instr(term, ' ') > 0 THEN substr(term, instr(term, ' ') + 1) ELSE '' END
    WHERE term IN (${validTerms}) AND (${built}) != term`);
  db.exec('CREATE INDEX IF NOT EXISTS knowledge_details_grade_semester ON knowledge_details (grade, semester)');
};

const ensureColumns = (db: Db): void => {
  if (!hasColumn(db, 'usage', 'code')) db.exec('ALTER TABLE usage ADD COLUMN code TEXT');
  if (!hasColumn(db, 'knowledge_details', 'term')) {
    db.exec(`ALTER TABLE knowledge_details ADD COLUMN term TEXT NOT NULL DEFAULT '${DEFAULT_KNOWLEDGE_TERM}'`);
  }
  db.exec('CREATE INDEX IF NOT EXISTS knowledge_details_term ON knowledge_details (term)');
  syncGradeSemester(db);
};

export const migrate = (db: Db): void => {
  const from = currentVersion(db);
  MIGRATIONS.slice(from).forEach((sql) => db.exec(sql));
  ensureColumns(db);
  db.exec('DELETE FROM schema_version');
  db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(MIGRATIONS.length);
};

export const openDb = (path: string): Db => {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
};
