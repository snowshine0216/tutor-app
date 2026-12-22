import { OFF } from '../figures/feature';
import { expect, it } from 'vitest';
import { openDb } from '../store/db';
import { parseLesson } from '../brain/reading';
import { listAttempts } from './attempts';
import { recordTurn } from './reading';

const lesson = { id: 'test', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  { sentence: 'Which is a fruit?', options: ['apple', 'ball'], kind: 'choose', answer: 'apple', meaning: '水果', prompt: '选哪个？' },
] })) };
const events = [
  { kind: 'answer', right: true, answer: 'apple' }, { kind: 'answer', right: false, answer: 'ball' },
  { kind: 'help' }, { kind: 'review' }, { kind: 'ignore' },
] as const;

const two = { id: 'test', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  { sentence: 'Which is a fruit?', options: ['apple', 'ball'], kind: 'choose', answer: 'apple', meaning: '水果', prompt: '选哪个？' },
  { sentence: 'Which is a toy?', options: ['apple', 'ball'], kind: 'choose', answer: 'ball', meaning: '玩具', prompt: '选哪个？' },
] })) };
const moves = [
  { kind: 'answer', right: true, answer: 'apple' }, { kind: 'answer', right: false, answer: 'ball' },
  { kind: 'help' }, { kind: 'review' }, { kind: 'review' }, { kind: 'lost' },
] as const; // a repeated review is a retry; lost is a delivery that never reached the server

const product = <T,>(items: readonly T[], size: number): T[][] =>
  size === 0 ? [[]] : product(items, size - 1).flatMap(rest => items.map(item => [...rest, item]));

type Row = { student: string; right: boolean; err: string; failCount: number };
type Move = (typeof moves)[number] | { readonly kind: 'answer'; readonly right: boolean; readonly answer: string };
type Sess = { solved?: string; row?: Row };
type World = { rows: Row[]; receipts: (string | null)[] };

// Independent oracle, written from the documented rules (R150, R184), not from decideReadingAttempt:
// a right first answer records nothing; help and review record one row; a repeat of an unsolved question refreshes that
// row; an explicit manual review (err review) is never turned back into help, wrong or resolved by a later event.
const status = (r: Row, obs: string): string =>
  r.right ? 'resolved' : obs === 'review' || r.err === 'review' ? 'review' : obs === 'help' ? 'help' : 'wrong';
const fresh = (obs: Move, solved?: string): Row =>
  obs.kind === 'review' ? { student: solved ?? '', right: false, err: 'review', failCount: 1 }
    : obs.kind === 'help' ? { student: solved ?? '', right: !!solved, err: solved ? 'help' : 'blank', failCount: 1 }
      : { student: 'ball', right: false, err: 'wrong', failCount: 1 };
// The stored err a first answer leaves on a row that had none, by whether the row is a manual review (rule table, T105/R184/R189).
const FIRST_ANSWER_ERR = { manual: { right: 'review', wrong: 'review' }, auto: { right: 'help', wrong: 'wrong' } } as const;
const inSession = (row: Row, obs: Move): Row | null => {
  if (obs.kind === 'review') return { ...row, right: false, err: row.right || !row.student ? 'review' : row.err };
  if (obs.kind !== 'answer' || row.student) return null;
  const err = FIRST_ANSWER_ERR[row.err === 'review' ? 'manual' : 'auto'][obs.right ? 'right' : 'wrong'];
  return { ...row, student: obs.answer, right: obs.right && row.err !== 'review', err };
};
const refreshed = (prior: Row, obs: Move, solved = ''): Row => ({ ...prior, failCount: prior.failCount + 1,
  student: prior.student || (obs.kind === 'answer' ? obs.answer : solved),
  err: prior.err === 'review' || (!prior.student && obs.kind === 'review') ? 'review'
    : prior.student ? prior.err : obs.kind === 'answer' ? 'wrong' : prior.err });
const bySig = (rows: Row[]) => [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
const step = (w: World, s: Sess, ev: Move): { w: World; s: Sess } => {
  if (ev.kind === 'lost' || (ev.kind === 'answer' && s.solved !== undefined)) return { w, s };
  const obs = ev;
  const solved = obs.kind === 'help' || obs.kind === 'review' ? s.solved : undefined;
  const done = (rows: Row[], row: Row, kind: string, sess: Sess = s) =>
    ({ w: { rows, receipts: [...w.receipts, status(row, kind)] }, s: { ...sess, row } });
  const solvedNow = ev.kind === 'answer' && ev.right ? { ...s, solved: ev.answer } : s;
  if (s.row) {
    const next = inSession(s.row, obs);
    return next ? done(w.rows.map(r => (r === s.row ? next : r)), next, obs.kind) : { w, s };
  }
  if (obs.kind === 'answer' && obs.right) return { w, s: solvedNow };
  if (obs.kind === 'help' && solved) return done([...w.rows, fresh(obs, solved)], fresh(obs, solved), 'help');
  const prior = w.rows.find(r => !r.right);
  if (obs.kind === 'help' && prior) return { w, s };
  if (!prior) { const r = fresh(obs, solved); return done([...w.rows, r], r, obs.kind); }
  const next = refreshed(prior, obs, solved);
  return done(w.rows.map(r => (r === prior ? next : r)), next, obs.kind);
};

// Play one trace through the real recorder and the model side by side; a lost event reaches neither.
const play = (db: ReturnType<typeof openDb>, trace: readonly (typeof moves)[number][]) => {
  const sessions = [0, 1].map(i => ({ lesson: { ...two, id: `L${i}` }, turns: [], solved: new Map<number, string>(), recorded: new Map<number, string>() }));
  let model = { w: { rows: [], receipts: [] } as World, s: {} as Sess };
  let model2 = { w: { rows: [], receipts: [] } as World, s: {} as Sess };
  let statuses2: string[] = []; // question two's receipt statuses, in order
  const receipts = trace.map((event, i) => {
    const page = sessions[i < 2 ? 0 : 1]; // a second recognition of the same worksheet has its own lesson id
    if (i === 2) { model = { ...model, s: {} }; model2 = { ...model2, s: {} }; }
    model = step(model.w, model.s, event);
    if (event.kind === 'lost') return null;
    const second = i % 2 ? { kind: 'help' as const } : { kind: 'answer' as const, right: true, answer: 'ball' };
    model2 = step(model2.w, model2.s, second);
    const r2 = recordTurn(db, { feature: OFF, dataDir: '' }, page, 2, second);
    if (r2) statuses2 = [...statuses2, r2.status];
    return recordTurn(db, { feature: OFF, dataDir: '' }, page, 1, event);
  });
  return { model, model2, receipts, statuses2 };
};

const rowsOf = (db: ReturnType<typeof openDb>, question: string): Row[] => listAttempts(db, OFF).filter(a => a.question === question)
  .map(a => ({ student: a.student, right: a.right, err: a.err, failCount: a.failCount ?? 1 }));

// A manual review opens the first session (event 0): the next event of that session, right or wrong, leaves a review receipt
// (a first answer on it, or a repeated review) and the stored row is still err review.
const manualPersists = (trace: readonly Move[], receipts: ({ status: string } | null)[], rows: Row[]): boolean => {
  if (trace[0].kind !== 'review') return true;
  const later = receipts[1] ? [receipts[1].status] : [];
  return later.every(s => s === 'review') && rows.some(r => r.err === 'review');
};

const checkTrace = (db: ReturnType<typeof openDb>, trace: readonly (typeof moves)[number][]) => {
  const { model, model2, receipts, statuses2 } = play(db, trace);
  const label = JSON.stringify(trace.map(e => e.kind));
  const statuses = receipts.flatMap(r => (r ? [r.status] : []));
  expect(bySig(rowsOf(db, 'Which is a fruit?')), label).toEqual(bySig(model.w.rows));
  expect(statuses, label).toEqual(model.w.receipts);
  expect(manualPersists(trace, receipts, rowsOf(db, 'Which is a fruit?')), label).toBe(true);
  expect(bySig(rowsOf(db, 'Which is a toy?')), label).toEqual(bySig(model2.w.rows));
  expect(statuses2, label).toEqual(model2.w.receipts); // question two: exact rows above, exact receipts here
  expect(db.prepare('SELECT count(*) AS n FROM knowledge').get(), label).toMatchObject({ n: 0 });
};

it('reading.receipt.source: two questions across a new session never double-save, overwrite manual or write vocabulary', () => {
  const db = openDb(':memory:');
  try {
    for (const trace of product(moves, 4)) {
      db.exec('DELETE FROM attempts; DELETE FROM reading_sessions; DELETE FROM knowledge; DELETE FROM attempt_stats');
      checkTrace(db, trace);
    }
  } finally { db.close(); }
}, 30_000);

it('G4 models first-answer and review history across every three-event sequence', () => {
  const db = openDb(':memory:');
  try {
    for (const a of events) for (const b of events) for (const c of events) {
      db.exec('DELETE FROM attempts');
      const page = { lesson, turns: [], solved: new Map<number, string>(), recorded: new Map<number, string>() };
      const trace = [a, b, c];
      for (const event of trace) recordTurn(db, { feature: OFF, dataDir: '' }, page, 1, event);
      const first = trace.find(e => e.kind === 'answer');
      const manual = trace.some(e => e.kind === 'review');
      const help = trace.some(e => e.kind === 'help');
      const expected = manual || help || first?.right === false
        ? [{ student: first?.answer ?? '', right: !manual && first?.right === true, failCount: 1 }] : [];
      expect(listAttempts(db, OFF), JSON.stringify(trace)).toMatchObject(expected);
    }
  } finally { db.close(); }
});
