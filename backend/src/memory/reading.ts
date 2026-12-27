import type { FigureArg, FigureFeature, ServerDeps } from '../figures/feature';
import { findQuestion, type Conversation, type KeyedLesson, type KeyedQuestion } from '../brain/reading';
import type { Db } from '../store/db';
import { listAttempts, localDay, markReview, saveAttempts, toAttempt, type Attempt } from './attempts';
import { decideReadingAttempt, storedErr, type ReadingDecision, type ReadingObservation } from './reading-decision';
import { sameItem } from './question';
import { linkAttempt, pruneFigures, type Resolved } from '../figures/store';

// Link the crop and drop the one it replaced, in the caller's transaction; the files to delete after COMMIT are returned.
const replaceLink = (db: Db, attemptId: string, figure: Resolved, source?: string): string[] => {
  const replaced = linkAttempt(db, attemptId, figure, source);
  return replaced ? pruneFigures(db, [replaced]) : [];
};

export type ReadingMistakeEvent = {
  saved: true; status: 'help' | 'resolved' | 'review' | 'wrong'; updated: boolean; failCount: number; n: number; question: string;
};

const persistDecision = (db: Db, decision: ReadingDecision, candidate: Attempt, now: Date): Attempt => {
  const { action, outcome, manual } = decision;
  const row = action.kind === 'create' ? candidate : action.attempt;
  const right = !manual && (outcome === 'help' || outcome === 'right');
  const a = { ...row, manual, right, err: storedErr(decision) };
  if (action.kind === 'create') {
    saveAttempts(db, [a]);
    return a;
  }
  const refresh = action.kind === 'refresh' || action.touchDate === true;
  db.prepare('UPDATE attempts SET student=?, is_right=?, err=?, ts=?, day=? WHERE id=?')
    .run(a.student, a.right ? 1 : 0, a.err, refresh ? now.getTime() : a.ts, refresh ? localDay(now) : a.day, a.id);
  if (action.kind === 'refresh') {
    db.prepare(`INSERT INTO attempt_stats (id, fail_count) VALUES (?,?)
      ON CONFLICT(id) DO UPDATE SET fail_count=excluded.fail_count`).run(a.id, a.failCount ?? 1);
  }
  return a;
};

type FigureStore = { dataDir: string; feature: FigureFeature };
export const figuresOf = ({ config, figures }: ServerDeps): FigureStore => ({ dataDir: config.dataDir, feature: figures });

// Carry the checked verdict across the transport boundary without parsing it as another utterance.
// figureRef: an explicit staged crop for this question (rejected before any write if it is foreign); without one, the
// newest live crop staged for this lesson and question is used (voice answers carry no ref).
export const recordTurn = (db: Db, figures: FigureStore, page: Conversation, n: number, event: ReadingObservation, now = new Date(), figureRef?: FigureArg) => {
  const solved = page.solved?.get(n);
  if (event.kind === 'answer' && solved) return null;
  const observation = (event.kind === 'help' || event.kind === 'review') && solved ? { ...event, solved } : event;
  const receipt = persistObservation(db, page.lesson, n, observation, now, figures, page.recorded, figureRef);
  if (event.kind === 'answer' && event.right && !solved) page.solved?.set(n, event.answer);
  return receipt;
};

// The photo hash (lesson.source) is the durable identity; the lesson id only scopes staging. Older lessons fall back to it.
const itemFigure = (r?: Resolved, source?: string) => (r ? { key: `${source ?? r.scope}|${r.occ}||${r.figure?.hash ?? ''}`, missing: !r.figure } : undefined);

type Session = Attempt | undefined;
type Decision = ReadingDecision | null;
type Write = { session: Session; figure: Resolved | undefined; lesson: KeyedLesson; candidate: Attempt; now: Date };

// The attempt this question already has (by durable alias, else the session map) and an open mistake on the same item.
const lookup = (db: Db, feature: FigureFeature, lesson: KeyedLesson, q: KeyedQuestion, key: string, sessionSeen: Map<number, string> | undefined, figure?: Resolved) => {
  const alias = db.prepare('SELECT attempt_id FROM reading_sessions WHERE id=?').get(key) as { attempt_id: string } | undefined;
  // Retain compatibility with attempts recorded before durable aliases existed.
  const sessionId = alias?.attempt_id ?? sessionSeen?.get(q.n) ?? key;
  const rows = listAttempts(db, feature, Number.MAX_SAFE_INTEGER);
  const prior = rows.find(a => !a.deleted && !a.right && a.subject === lesson.subject
    && sameItem({ text: a.originalQuestion ?? a.question, figure: a.figure }, { text: q.sentence, figure: itemFigure(figure, lesson.source) }));
  return { session: rows.find(a => a.id === sessionId), prior };
};

const candidateOf = (lesson: KeyedLesson, q: KeyedQuestion, observation: Exclude<ReadingObservation, { kind: 'ignore' }>) => ({
  source: 'homework' as const, subject: lesson.subject, skill: '拍照读题', question: q.sentence,
  student: observation.kind === 'answer' ? observation.answer : observation.solved ?? '', correct: q.answer, right: false,
  err: '',
});

// Write the decision in the caller's transaction. An ignored one still links a crop that finished uploading after the first save.
const applyDecision = (db: Db, decision: Decision, w: Write): { saved?: Attempt; files: string[] } => {
  if (!decision) {
    return { files: w.figure && w.session && !w.session.deleted ? replaceLink(db, w.session.id, w.figure, w.lesson.source) : [] };
  }
  const saved = persistDecision(db, decision, w.candidate, w.now);
  if (decision.manual) markReview(db, saved.id, w.now.getTime());
  db.prepare('INSERT OR IGNORE INTO reading_sessions (id, attempt_id) VALUES (?,?)').run(w.candidate.id, saved.id);
  return { saved, files: w.figure ? replaceLink(db, saved.id, w.figure, w.lesson.source) : [] };
};

const receiptOf = (decision: ReadingDecision, saved: Attempt, q: KeyedQuestion): ReadingMistakeEvent => {
  const status = decision.manual ? 'review' : saved.right ? 'resolved' : decision.outcome === 'blank' ? 'help' : 'wrong';
  return { saved: true, status, updated: decision.action.kind !== 'create', failCount: saved.failCount ?? 1, n: q.n, question: q.sentence };
};

const transaction = <T,>(db: Db, write: () => T): T => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = write();
    db.exec('COMMIT');
    return result;
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};

const persistObservation = (
  db: Db, lesson: KeyedLesson, n: number, observation: ReadingObservation, now: Date, figures: FigureStore,
  sessionSeen?: Map<number, string>, figureRef?: FigureArg,
):ReadingMistakeEvent | null => {
  if (observation.kind === 'ignore') return null;
  const q = findQuestion(lesson, n);
  if (!q) return null;
  const key = `reading-${lesson.id}-${q.n}`;
  const { saved, files, decision } = transaction(db, () => {
    const figure = figures.feature.reading(db, q, lesson.id, now, figureRef);
    const { session, prior } = lookup(db, figures.feature, lesson, q, key, sessionSeen, figure);
    const decision = decideReadingAttempt(observation, session, prior);
    const candidate = toAttempt(candidateOf(lesson, q, observation), now, key);
    return { decision, ...applyDecision(db, decision, { session, figure, lesson, candidate, now }) };
  });
  figures.feature.removeFiles(figures.dataDir, files); // after COMMIT only
  if (!saved || !decision) return null;
  sessionSeen?.set(q.n, saved.id);
  return receiptOf(decision, saved, q);
};
