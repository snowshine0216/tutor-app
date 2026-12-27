import type { Subject } from '@tutor/shared';
import type { Db } from '../store/db';
import { writeTransaction } from '../store/write-transaction';
import { localDay, type Attempt } from './attempts';
import { clean, profileOf, sameItem } from './question';

type Row = { id: number; subject: Subject; question: string; last_at: number; count: number; figure_key: string | null };
type Question = { subject: Subject; question: string; figure?: { key: string; missing: boolean } };
type Reading = { id: string; n: number };
type Filter = { subject?: Subject; from?: string; to?: string };

// A sign counts beside a number, a box or a bracket, also before the first one (□+5=12). Dashes are one minus sign.
const OPERATORS = new Map([['−', '-'], ['–', '-'], ['—', '-'], ['~', '-'], ['×', '*'], ['÷', '/']]);
const SIGN = /(?<=[\d□)]\s*)[+\-−–—~×÷*/]|[+\-−–—~×÷*/](?=\s*[\d□(])/g;
const operatorsOf = (q: string): string => (clean(q).match(SIGN) ?? []).map(op => OPERATORS.get(op) ?? op).join('');

const identity = (q: Question) => ({ text: q.question, figure: q.figure, profile: profileOf(q.question), ops: operatorsOf(q.question) });

const forSubject = (db: Db, subject: Subject) => db.prepare(
  'SELECT * FROM explained_questions WHERE subject = ? ORDER BY last_at DESC, id DESC',
).all(subject) as Row[];

const indexed = (rows: readonly Row[]) => rows.map(row => ({
  row,
  item: identity({ ...row, figure: row.figure_key ? { key: row.figure_key, missing: row.figure_key.endsWith('|') } : undefined }),
}));

const match = (rows: ReturnType<typeof indexed>, q: Question) => {
  const item = identity(q);
  return rows.find(entry => entry.item.profile.numbers === item.profile.numbers
    && entry.item.ops === item.ops && sameItem(entry.item, item))?.row;
};

const receipt = (db: Db, reading: Reading) => db.prepare(
  `SELECT COALESCE(q.count, 0) AS count FROM explained_readings r
   LEFT JOIN explained_questions q ON q.id = r.question_id WHERE r.reading_id = ? AND r.n = ?`,
).get(reading.id, reading.n) as { count: number } | undefined;

const relate = (db: Db, reading: Reading, id: number) => db.prepare(
  'INSERT INTO explained_readings (reading_id,n,question_id) VALUES (?,?,?)',
).run(reading.id, reading.n, id);

const addQuestion = (db: Db, q: Question, at: number) => Number(db.prepare(
  'INSERT INTO explained_questions (subject,question,figure_key,first_at,last_at,count) VALUES (?,?,?,?,?,1)',
).run(q.subject, q.question, q.figure?.key ?? null, at, at).lastInsertRowid);

const increment = (db: Db, row: Row, reading: Reading, at: number) => {
  const already = db.prepare('SELECT 1 FROM explained_readings WHERE question_id = ? AND reading_id = ?').get(row.id, reading.id);
  if (already) return row.count;
  db.prepare('UPDATE explained_questions SET count = count + 1, last_at = MAX(last_at, ?) WHERE id = ?').run(at, row.id);
  return row.count + 1;
};

export const recordExplanation = (db: Db, reading: Reading, question: Question, now: Date) => writeTransaction(db, () => {
  const seen = receipt(db, reading);
  if (seen) return seen.count;
  const row = match(indexed(forSubject(db, question.subject)), question);
  const at = now.getTime();
  const id = row?.id ?? addQuestion(db, question, at);
  const count = row ? increment(db, row, reading, at) : 1;
  relate(db, reading, id);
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
  return (a: Attempt) => match(bySubject.get(a.originalSubject ?? a.subject) ?? [], { ...a, question: a.originalQuestion ?? a.question })?.count;
};
