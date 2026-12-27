import type { Subject } from '@tutor/shared';
import type { Db } from '../store/db';
import { writeTransaction } from '../store/write-transaction';
import { localDay, type Attempt } from './attempts';
import { explainedIdentity, sameExplainedItem } from './explained-question';

type Row = { id: number; subject: Subject; question: string; last_at: number; count: number; figure_key: string | null };
type Question = { subject: Subject; question: string; figure?: { key: string; missing: boolean } };
type Reading = { id: string; n: number };
type PageQuestion = Question & { n: number };
type Filter = { subject?: Subject; from?: string; to?: string };

const forSubject = (db: Db, subject: Subject) => db.prepare(
  'SELECT * FROM explained_questions WHERE subject = ? ORDER BY last_at DESC, id DESC',
).all(subject) as Row[];

const indexed = (rows: readonly Row[]) => rows.map(row => ({
  row,
  item: explainedIdentity({ ...row, figure: row.figure_key ? { key: row.figure_key, missing: row.figure_key.endsWith('|') } : undefined }),
}));

const match = (rows: ReturnType<typeof indexed>, item: ReturnType<typeof explainedIdentity>, subject: Subject) =>
  rows.find(entry => sameExplainedItem(entry.item, item, subject));

const receipt = (db: Db, reading: Reading) => db.prepare(
  `SELECT COALESCE(q.count, 0) AS count FROM explained_readings r
   LEFT JOIN explained_questions q ON q.id = r.question_id WHERE r.reading_id = ? AND r.n = ?`,
).get(reading.id, reading.n) as { count: number } | undefined;

// Keep every position's first receipt, even after its question row is deleted.
const relate = (db: Db, reading: Reading, id: number, positions: readonly number[]) => {
  const insert = db.prepare(`INSERT INTO explained_readings (reading_id,n,question_id) VALUES (?,?,?)
    ON CONFLICT(reading_id,n) DO NOTHING`);
  [reading.n, ...positions].forEach(n => insert.run(reading.id, n, id));
};

const addQuestion = (db: Db, q: Question, at: number) => Number(db.prepare(
  'INSERT INTO explained_questions (subject,question,figure_key,first_at,last_at,count) VALUES (?,?,?,?,?,1)',
).run(q.subject, q.question, q.figure?.key ?? null, at, at).lastInsertRowid);

const increment = (db: Db, row: Row, reading: Reading, at: number) => {
  const already = db.prepare('SELECT 1 FROM explained_readings WHERE question_id = ? AND reading_id = ?').get(row.id, reading.id);
  if (already) return row.count;
  db.prepare('UPDATE explained_questions SET count = count + 1, last_at = MAX(last_at, ?) WHERE id = ?').run(at, row.id);
  return row.count + 1;
};

export const recordExplanation = (db: Db, reading: Reading, question: Question, now: Date, peers: () => readonly PageQuestion[] = () => []) =>
  writeTransaction(db, () => {
    const seen = receipt(db, reading);
    if (seen) return seen.count;
    const item = explainedIdentity(question);
    const entries = indexed(forSubject(db, question.subject));
    const existing = match(entries, item, question.subject);
    const at = now.getTime();
    const id = existing?.row.id ?? addQuestion(db, question, at);
    const count = existing ? increment(db, existing.row, reading, at) : 1;
    const positions = peers().filter(peer => {
      if (peer.n === reading.n || peer.subject !== question.subject) return false;
      const other = explainedIdentity(peer);
      const prior = match(entries, other, question.subject);
      return prior ? prior === existing : sameExplainedItem(item, other, question.subject);
    }).map(peer => peer.n);
    relate(db, reading, id, positions);
    return count;
  });

const view = ({ id, subject, question, count, last_at }: Row) => ({ id, subject, question, count, day: localDay(new Date(last_at)) });

export const explanationsPage = (db: Db, filter: Filter, page: number) => {
  const rows = filter.subject ? forSubject(db, filter.subject) :
    db.prepare('SELECT * FROM explained_questions ORDER BY last_at DESC, id DESC').all() as Row[];
  const { from, to } = filter;
  const list = rows.map(view).filter(row => (!from || row.day >= from) && (!to || row.day <= to));
  const size = 20;
  return { rows: list.slice((page - 1) * size, page * size), total: list.length, page, size };
};

export const deleteExplanation = (db: Db, id: number) => db.prepare('DELETE FROM explained_questions WHERE id = ?').run(id).changes > 0;

export const explainedCounts = (db: Db) => {
  const all = db.prepare('SELECT * FROM explained_questions ORDER BY last_at DESC, id DESC').all() as Row[];
  const bySubject = new Map([...Map.groupBy(all, row => row.subject)].map(([subj, rows]) => [subj, indexed(rows)] as const));
  return (a: Attempt) => {
    const subject = a.originalSubject ?? a.subject;
    return match(bySubject.get(subject) ?? [],
      explainedIdentity({ ...a, question: a.originalQuestion ?? a.question }), subject)?.row.count;
  };
};
