import { questionAt, type Conversation, type KeyedLesson } from '../brain/reading';
import type { Db } from '../store/db';
import { listAttempts, localDay, saveAttempts, toAttempt, type Attempt } from './attempts';
import { decideReadingAttempt, type ReadingDecision, type ReadingObservation } from './reading-decision';
import { sameItem } from './question';
import { latestStaged, linkAttempt, resolveBinding, type Resolved } from '../figures/store';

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
// figureRef: an explicit staged crop for this question (rejected before any write if it is foreign); without one, the
// newest live crop staged for this lesson and question is used (voice answers carry no ref).
export const recordTurn = (db: Db, page: Conversation, n: number, event: ReadingObservation, now = new Date(), figureRef?: string) => {
  const solved = page.solved?.get(n);
  if (event.kind === 'answer' && solved) return null;
  const observation = (event.kind === 'help' || event.kind === 'review') && solved ? { ...event, solved } : event;
  const receipt = persistObservation(db, page.lesson, n, observation, now, page.recorded, figureRef);
  if (event.kind === 'answer' && event.right && !solved) page.solved?.set(n, event.answer);
  return receipt;
};

const figureFor = (db: Db, lessonId: string, n: number, now: Date, ref?: string): Resolved | undefined =>
  ref ? resolveBinding(db, lessonId, { ref, n, part: '' }, now) : latestStaged(db, { scope: lessonId, n, part: '' }, now);
const itemFigure = (r?: Resolved) => (r?.figure ? { key: `${r.scope}|${r.n}|${r.part}|${r.figure.hash}`, missing: false } : undefined);

const persistObservation = (
  db: Db, lesson: KeyedLesson, n: number, observation: ReadingObservation, now: Date, sessionSeen?: Map<number, string>, figureRef?: string,
): ReadingMistakeEvent | null => {
  if (observation.kind === 'ignore') return null;
  const q = questionAt(lesson, n);
  const key = `reading-${lesson.id}-${q.n}`;
  db.exec('BEGIN IMMEDIATE');
  try {
    const figure = figureFor(db, lesson.id, q.n, now, figureRef);
    const alias = db.prepare('SELECT attempt_id FROM reading_sessions WHERE id=?').get(key) as { attempt_id: string } | undefined;
    // Retain compatibility with attempts recorded before durable aliases existed.
    const sessionId = alias?.attempt_id ?? sessionSeen?.get(q.n) ?? key;
    const rows = listAttempts(db, Number.MAX_SAFE_INTEGER);
    const session = rows.find(a => a.id === sessionId);
    const prior = rows.find(a => !a.deleted && !a.right && a.subject === lesson.subject
      && sameItem({ text: a.originalQuestion ?? a.question, figure: a.figure }, { text: q.sentence, figure: itemFigure(figure) }));
    const decision = decideReadingAttempt(observation, {
      source: 'homework', subject: lesson.subject, skill: '拍照读题', question: q.sentence,
      student: observation.kind === 'answer' ? observation.answer : observation.solved ?? '', correct: q.answer, right: false,
      err: observation.kind === 'answer' ? 'wrong' : observation.kind === 'review' ? 'review' : 'blank',
    }, session, prior);
    if (decision.kind === 'ignore') {
      if (figure && session && !session.deleted) linkAttempt(db, session.id, figure); // a crop that finished uploading after the first save
      db.exec('COMMIT');
      return null;
    }
    const saved = persistDecision(db, decision, now, key);
    db.prepare('INSERT OR IGNORE INTO reading_sessions (id, attempt_id) VALUES (?,?)').run(key, saved.id);
    if (figure) linkAttempt(db, saved.id, figure); // a replaced crop is purged once its staging window passes
    db.exec('COMMIT');
    sessionSeen?.set(q.n, saved.id);
    if (decision.kind !== 'create' && !decision.notify) return null;
    const status = saved.right ? 'resolved' : observation.kind === 'review' || saved.err === 'review' ? 'review'
      : observation.kind === 'help' ? 'help' : 'wrong';
    return { saved: true, status, updated: decision.kind !== 'create', failCount: saved.failCount ?? 1, n: q.n, question: q.sentence };
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};
