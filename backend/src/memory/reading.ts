import type { FigureArg, FigureFeature, ServerDeps } from '../figures/feature';
import type { Conversation, KeyedLesson, KeyedQuestion } from '../brain/reading';
import type { Db } from '../store/db';
import { writeTransaction } from '../store/write-transaction';
import { listAttempts, localDay, markReview, recordCheckTs, saveAttempts, toAttempt, type Attempt } from './attempts';
import { decideReadingAttempt, type ReadingDecision } from './reading-decision';
import { sameItem } from './question';
import { linkAttempt, pruneFigures, type Resolved } from '../figures/store';

// The question she is on (D67); an unknown number falls back to the first. A notes-only page (T143) has none.
export const findQuestion = (l: KeyedLesson, n?: number): KeyedQuestion | undefined => l.questions.find((q) => q.n === n) ?? l.questions[0];

// Link the crop and drop the one it replaced, in the caller's transaction; the files to delete after COMMIT are returned.
const replaceLink = (db: Db, attemptId: string, figure: Resolved, source?: string): string[] => {
  const replaced = linkAttempt(db, attemptId, figure, source);
  return replaced ? pruneFigures(db, [replaced]) : [];
};

type ReadingMistakeEvent = {
  saved: true; status: 'review'; updated: boolean; failCount: number; n: number; question: string;
};

const persistDecision = (db: Db, decision: ReadingDecision, candidate: Attempt, now: Date): Attempt => {
  const { action } = decision;
  const row = action.kind === 'create' ? candidate : action.attempt;
  const a = { ...row, manual: true, right: false, err: 'review' };
  if (action.kind === 'create') {
    saveAttempts(db, [a]);
    return a;
  }
  const refresh = action.kind === 'refresh' || action.touchDate;
  if (refresh) recordCheckTs(db, a.id);
  db.prepare('UPDATE attempts SET student=?, is_right=?, err=?, ts=?, day=? WHERE id=?')
    .run(a.student, 0, 'review', refresh ? now.getTime() : a.ts, refresh ? localDay(now) : a.day, a.id);
  if (action.kind === 'refresh') {
    db.prepare(`INSERT INTO attempt_stats (id, fail_count) VALUES (?,?)
      ON CONFLICT(id) DO UPDATE SET fail_count=excluded.fail_count`).run(a.id, a.failCount ?? 1);
  }
  return a;
};

type FigureStore = { dataDir: string; feature: FigureFeature };
export const figuresOf = ({ config, figures }: ServerDeps): FigureStore => ({ dataDir: config.dataDir, feature: figures });

// The photo hash (lesson.source) is the durable identity; the lesson id only scopes staging. Older lessons fall back to it.
export const itemFigure = (r?: Resolved, source?: string) => (r ? { key: `${source ?? r.scope}|${r.occ}||${r.figure?.hash ?? ''}`, missing: !r.figure } : undefined);

type Session = Attempt | undefined;
type Decision = ReadingDecision | null;
type Write = { session: Session; figure: Resolved | undefined; lesson: KeyedLesson; candidate: Attempt; now: Date };

// The attempt this question already has (by durable alias, else the session map) and an open mistake on the same item.
const lookup = (db: Db, feature: FigureFeature, lesson: KeyedLesson, q: KeyedQuestion, key: string, sessionSeen: Map<number, string> | undefined, figure?: Resolved) => {
  const alias = db.prepare('SELECT attempt_id FROM reading_sessions WHERE id=?').get(key) as { attempt_id: string } | undefined;
  // Retain compatibility with attempts recorded before durable aliases existed.
  const sessionId = alias?.attempt_id ?? sessionSeen?.get(q.n) ?? key;
  const rows = listAttempts(db, feature, Number.MAX_SAFE_INTEGER);
  const prior = rows.find(a => !a.deleted && !a.added && !a.right && a.subject === lesson.subject
    && sameItem({ text: a.originalQuestion ?? a.question, figure: a.figure }, { text: q.sentence, figure: itemFigure(figure, lesson.source) }));
  return { session: rows.find(a => a.id === sessionId), prior };
};

const candidateOf = (lesson: KeyedLesson, q: KeyedQuestion) => ({
  source: 'homework' as const, subject: lesson.subject, skill: '拍照读题', question: q.sentence,
  student: '', correct: q.answer, right: false, err: 'review',
});

// Write the decision in the caller's transaction.
const applyDecision = (db: Db, decision: Decision, w: Write): { saved?: Attempt; files: string[] } => {
  if (!decision) {
    return { files: w.figure && w.session && !w.session.deleted ? replaceLink(db, w.session.id, w.figure, w.lesson.source) : [] };
  }
  const saved = persistDecision(db, decision, w.candidate, w.now);
  markReview(db, saved.id, w.now.getTime());
  db.prepare('INSERT OR IGNORE INTO reading_sessions (id, attempt_id) VALUES (?,?)').run(w.candidate.id, saved.id);
  return { saved, files: w.figure ? replaceLink(db, saved.id, w.figure, w.lesson.source) : [] };
};

const receiptOf = (decision: ReadingDecision, saved: Attempt, q: KeyedQuestion): ReadingMistakeEvent => ({
  saved: true, status: 'review', updated: decision.action.kind !== 'create', failCount: saved.failCount ?? 1, n: q.n, question: q.sentence,
});

// Record 记为待复习题 for this question.
// figureRef: an explicit staged crop for this question (rejected before any write if it is foreign); without one, the
// newest live crop staged for this lesson and question is used.
export const recordTurn = (
  db: Db, figures: FigureStore, page: Conversation, n: number, now = new Date(), figureRef?: FigureArg,
): ReadingMistakeEvent | null => {
  const { lesson, recorded: sessionSeen } = page;
  const q = findQuestion(lesson, n);
  if (!q) return null;
  const key = `reading-${lesson.id}-${q.n}`;
  const { saved, files, decision } = writeTransaction(db, () => {
    const figure = figures.feature.reading(db, q, lesson.id, now, figureRef);
    const { session, prior } = lookup(db, figures.feature, lesson, q, key, sessionSeen, figure);
    const decision = decideReadingAttempt(session, prior);
    const candidate = toAttempt(candidateOf(lesson, q), now, key);
    return { decision, ...applyDecision(db, decision, { session, figure, lesson, candidate, now }) };
  });
  figures.feature.removeFiles(figures.dataDir, files); // after COMMIT only
  if (!saved || !decision) return null;
  sessionSeen?.set(q.n, saved.id);
  return receiptOf(decision, saved, q);
};
