import { questionAt, type Conversation, type KeyedLesson } from '../brain/reading';
import type { Db } from '../store/db';
import { listAttempts, localDay, saveAttempts, toAttempt, type Attempt } from './attempts';
import { decideReadingAttempt, type ReadingDecision, type ReadingObservation } from './reading-decision';
import { sameQuestion } from './question';

export type ReadingMistakeEvent = {
  saved: true; status: 'help' | 'resolved' | 'review' | 'wrong'; updated: boolean; failCount: number; n: number; question: string;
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

// Carry the checked verdict across the transport boundary without parsing it as another utterance.
export const recordTurn = (db: Db, page: Conversation, n: number, event: ReadingObservation, now = new Date()) => {
  const solved = page.solved?.get(n);
  if (event.kind === 'answer' && solved) return null;
  const observation = (event.kind === 'help' || event.kind === 'review') && solved ? { ...event, solved } : event;
  const receipt = persistObservation(db, page.lesson, n, observation, now, page.recorded);
  if (event.kind === 'answer' && event.right && !solved) page.solved?.set(n, event.answer);
  return receipt;
};

const persistObservation = (
  db: Db, lesson: KeyedLesson, n: number, observation: ReadingObservation, now: Date, sessionSeen?: Map<number, string>,
): ReadingMistakeEvent | null => {
  if (observation.kind === 'ignore') return null;
  const q = questionAt(lesson, n);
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
      student: observation.kind === 'answer' ? observation.answer : observation.solved ?? '', correct: q.answer, right: false,
      err: observation.kind === 'answer' ? 'wrong' : observation.kind === 'review' ? 'review' : 'blank',
    }, session, prior);
    if (decision.kind === 'ignore') { db.exec('COMMIT'); return null; }
    const saved = persistDecision(db, decision, now, key);
    db.prepare('INSERT OR IGNORE INTO reading_sessions (id, attempt_id) VALUES (?,?)').run(key, saved.id);
    db.exec('COMMIT');
    sessionSeen?.set(q.n, saved.id);
    if (decision.kind !== 'create' && !decision.notify) return null;
    const status = saved.right ? 'resolved' : observation.kind === 'review' || saved.err === 'review' ? 'review'
      : observation.kind === 'help' ? 'help' : 'wrong';
    return { saved: true, status, updated: decision.kind !== 'create', failCount: saved.failCount ?? 1, n: q.n, question: q.sentence };
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};
