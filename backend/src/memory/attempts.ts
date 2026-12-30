// Every answered question (homework item after confirmation, practice question when finished).
import type { Subject } from '@tutor/shared';
import type { AddedKind } from './calculator';
import type { FigureFeature } from '../figures/feature';
import type { Db } from '../store/db';

export type AttemptInput = {
  source: 'homework' | 'practice'; subject: Subject; skill: string; question: string;
  student: string; correct: string; right: boolean; err: string; level?: number; worksheetId?: string;
};
// figure: set only for visual questions. key = "source-or-scope|n|part|hash" (identity, see question.ts sameItem);
// available = a crop can be served; missing = known visual question saved without one.
type AttemptFigure ={ key: string; available: boolean; missing: boolean; at?: { scope: string; occ: number } }; // at: the occurrence a crop is staged for (T107 review #3)
export type Attempt = AttemptInput & { id: string; ts: number; day: string; checkTs?: number; manual?: boolean; added?: AddedKind; failCount?: number; deleted?: boolean; originalQuestion?: string; originalSubject?: Subject; figure?: AttemptFigure };

const pad = (n: number) => String(n).padStart(2, '0');
export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const toAttempt = (a: AttemptInput, at: Date, id: string): Attempt => ({ ...a, id, ts: at.getTime(), day: localDay(at), failCount: 1 });

export const saveAttempts = (db: Db, list: readonly Attempt[]): void => {
  const stmt = db.prepare(`INSERT INTO attempts (id, ts, day, source, subject, skill, question, student, correct, is_right, err, level, worksheet_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const statStmt = db.prepare(`INSERT INTO attempt_stats (id, fail_count) VALUES (?,?)
    ON CONFLICT(id) DO UPDATE SET fail_count=excluded.fail_count`);
  list.forEach((a) => {
    stmt.run(a.id, a.ts, a.day, a.source, a.subject, a.skill, a.question, a.student, a.correct,
      a.right ? 1 : 0, a.err, a.level ?? null, a.worksheetId ?? null);
    if ((a.failCount ?? 1) > 1) statStmt.run(a.id, a.failCount ?? 1);
  });
};

type Raw = Record<string, string | number | null>;
const figureOf = (r: Raw): AttemptFigure | undefined => r.fig_scope == null ? undefined : {
  key: `${r.fig_source ?? r.fig_scope}|${r.fig_n}|${r.fig_part}|${r.fig_hash}`, // the second field is the occurrence id (T107 review #3)
  available: r.fig_id != null && Number(r.deleted ?? 0) === 0, missing: Number(r.fig_missing) === 1,
  ...(Number(r.fig_missing) === 1 ? { at: { scope: String(r.fig_scope), occ: Number(r.fig_n) } } : {}),
};
const fromRow = (r: Raw): Attempt => ({
  ...(figureOf(r) ? { figure: figureOf(r) } : {}),
  ...(r.added_kind == null ? {} : { added: String(r.added_kind) as AddedKind }),
  ...(r.check_ts == null ? {} : { checkTs: Number(r.check_ts) }),
  manual: r.manual === 1,
  originalQuestion: r.original_question == null ? undefined : String(r.original_question),
  originalSubject: r.original_subject == null ? undefined : r.original_subject as Subject,
  deleted: Number(r.deleted ?? 0) === 1, id: String(r.id), ts: Number(r.ts), day: String(r.day), source: r.source as Attempt['source'], subject: r.subject as Attempt['subject'],
  skill: String(r.skill), question: String(r.question), student: String(r.student), correct: String(r.correct),
  right: Number(r.is_right) === 1, err: String(r.err ?? ''),
  failCount: Math.max(1, Number(r.fail_count ?? 1)),
  level: r.level === null ? undefined : Number(r.level), worksheetId: r.worksheet_id === null ? undefined : String(r.worksheet_id),
});

// Default omits 只是收藏 so no statistic, tutor context or automatic practice picker can include them.
export const listAttempts = (db: Db, feature: FigureFeature, limit = 5000): Attempt[] =>
  (db.prepare(feature.attemptQuery).all(limit) as Raw[]).map(fromRow);

// Opt-in only: 答题记录, photo cleanup/access, and explicit worksheet choices.
export const listAttemptsWithSaved = (db: Db, feature: FigureFeature, limit = 5000): Attempt[] =>
  (db.prepare(feature.attemptQueryWithSaved).all(limit) as Raw[]).map(fromRow);

export const markReview = (db: Db, id: string, at: number) => {
  db.prepare('INSERT OR IGNORE INTO attempt_reviews(attempt_id, at) VALUES (?, ?)').run(id, String(at));
};

export const editReview = (db: Db, id: string, err: string, at: number) => {
  if (err === 'review') markReview(db, id, at);
  else db.prepare('DELETE FROM attempt_reviews WHERE attempt_id=?').run(id);
};

// Remember the row's original check time before moving its ts; pre-step-21 refreshed rows have already lost it.
export const recordCheckTs = (db: Db, id: string): void => {
  db.prepare(`INSERT OR IGNORE INTO attempt_checks (attempt_id, ts)
    SELECT a.id, a.ts FROM attempts a
    LEFT JOIN attempt_stats st ON st.id = a.id
    WHERE a.id = ? AND COALESCE(st.fail_count, 1) = 1`).run(id);
};
