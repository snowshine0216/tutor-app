import { assessReadingAnswer, judgeReading } from '@tutor/shared';
import { questionAt, type KeyedLesson } from '../brain/reading';
import { needsHelp } from '../brain/reading-intent';
import type { Db } from '../store/db';
import { listAttempts, localDay, saveAttempts, toAttempt, type Attempt } from './attempts';
import { decideReadingAttempt, type ReadingDecision, type ReadingObservation } from './reading-decision';
import { sameQuestion } from './question';

export type ReadingMistakeEvent = {
  saved: true; updated: boolean; failCount: number; n: number; question: string;
};

const persistDecision = (db: Db, decision: Exclude<ReadingDecision, { kind: 'ignore' }>, now: Date, id: string): Attempt => {
  if (decision.kind === 'create') {
    const attempt = toAttempt(decision.input, now, id);
    saveAttempts(db, [attempt]);
    return attempt;
  }
  const a = decision.attempt;
  const refresh = decision.kind === 'refresh' || decision.touchDate === true;
  db.prepare('UPDATE attempts SET student=?, is_right=?, err=?, ts=?, day=? WHERE id=?')
    .run(a.student, a.right ? 1 : 0, a.err, refresh ? now.getTime() : a.ts, refresh ? localDay(now) : a.day, a.id);
  if (decision.kind === 'refresh') {
    db.prepare(`INSERT INTO attempt_stats (id, fail_count) VALUES (?,?)
      ON CONFLICT(id) DO UPDATE SET fail_count=excluded.fail_count`).run(a.id, a.failCount ?? 1);
  }
  return a;
};

// The SQL transaction keeps the write and its durable repeat identity together.
export const recordReading = (
  db: Db, lesson: KeyedLesson, n: number | undefined, said?: string,
  checked = false, now = new Date(), sessionSeen?: Map<number, string>,
): ReadingMistakeEvent | null => {
  const q = questionAt(lesson, n);
  const help = said === undefined || needsHelp(said);
  const assessment = !said || help ? { kind: 'none' as const } : assessReadingAnswer(q, said);
  const verdict = assessment.kind === 'verdict'
    ? assessment.verdict
    : (assessment.kind === 'none' && checked && said && !help ? judgeReading(q, said) : null);
  const observation: ReadingObservation = said === undefined ? { kind: 'review' } : help ? { kind: 'help' }
    : verdict ? { kind: 'answer', answer: verdict.answer, right: verdict.right } : { kind: 'ignore' };
  if (observation.kind === 'ignore') return null;
  const key = `reading-${lesson.id}-${q.n}`;
  db.exec('BEGIN IMMEDIATE');
  try {
    const alias = db.prepare('SELECT attempt_id FROM reading_sessions WHERE id=?').get(key) as { attempt_id: string } | undefined;
    // Retain compatibility with attempts recorded before durable aliases existed.
    const sessionId = alias?.attempt_id ?? sessionSeen?.get(q.n) ?? key;
    const rows = listAttempts(db, Number.MAX_SAFE_INTEGER);
    const session = rows.find(a => a.id === sessionId);
    const prior = rows.find(a => !a.deleted && !a.right && a.subject === lesson.subject
      && sameQuestion(a.originalQuestion ?? a.question, q.sentence));
    const decision = decideReadingAttempt(observation, {
      source: 'homework', subject: lesson.subject, skill: '拍照读题', question: q.sentence,
      student: verdict?.answer ?? '', correct: q.answer, right: false, err: verdict ? 'wrong' : 'blank',
    }, session, prior);
    if (decision.kind === 'ignore') { db.exec('COMMIT'); return null; }
    const saved = persistDecision(db, decision, now, key);
    db.prepare('INSERT OR IGNORE INTO reading_sessions (id, attempt_id) VALUES (?,?)').run(key, saved.id);
    db.exec('COMMIT');
    sessionSeen?.set(q.n, saved.id);
    if (decision.kind !== 'create' && !decision.notify) return null;
    return { saved: true, updated: decision.kind !== 'create', failCount: saved.failCount ?? 1, n: q.n, question: q.sentence };
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};
