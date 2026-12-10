// Every answered question (homework item after confirmation, practice question when finished).
import type { Subject } from '@tutor/shared';
import type { Db } from '../store/db';

export type AttemptInput = {
  source: 'homework' | 'practice'; subject: Subject; skill: string; question: string;
  student: string; correct: string; right: boolean; err: string; level?: number; worksheetId?: string;
};
export type Attempt = AttemptInput & { id: string; ts: number; day: string };

const pad = (n: number) => String(n).padStart(2, '0');
export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const toAttempt = (a: AttemptInput, at: Date, id: string): Attempt => ({ ...a, id, ts: at.getTime(), day: localDay(at) });

export const saveAttempts = (db: Db, list: readonly Attempt[]): void => {
  const stmt = db.prepare(`INSERT INTO attempts (id, ts, day, source, subject, skill, question, student, correct, is_right, err, level, worksheet_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  list.forEach((a) => stmt.run(a.id, a.ts, a.day, a.source, a.subject, a.skill, a.question, a.student, a.correct,
    a.right ? 1 : 0, a.err, a.level ?? null, a.worksheetId ?? null));
};

type Raw = Record<string, string | number | null>;
const fromRow = (r: Raw): Attempt => ({
  id: String(r.id), ts: Number(r.ts), day: String(r.day), source: r.source as Attempt['source'], subject: r.subject as Attempt['subject'],
  skill: String(r.skill), question: String(r.question), student: String(r.student), correct: String(r.correct),
  right: Number(r.is_right) === 1, err: String(r.err ?? ''),
  level: r.level === null ? undefined : Number(r.level), worksheetId: r.worksheet_id === null ? undefined : String(r.worksheet_id),
});

export const listAttempts = (db: Db, limit = 5000): Attempt[] =>
  (db.prepare('SELECT * FROM attempts ORDER BY ts DESC, id DESC LIMIT ?').all(limit) as Raw[]).map(fromRow);
