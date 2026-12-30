import { OFF } from '../figures/feature';
import { expect, it } from 'vitest';
import { openDb, type Db } from '../store/db';
import { parseLesson } from '../brain/reading';
import { listAttempts, localDay, markReview, saveAttempts, toAttempt } from './attempts';
import { recordTurn } from './reading';

const two = {
  id: 'test', ...parseLesson(JSON.stringify({
    subject: 'english', questions: [
      { sentence: 'Which is a fruit?', options: ['apple', 'ball'], kind: 'choose', answer: 'apple', meaning: '水果', prompt: '选哪个？' },
      { sentence: 'Which is a toy?', options: ['apple', 'ball'], kind: 'choose', answer: 'ball', meaning: '玩具', prompt: '选哪个？' },
    ],
  })),
};

const START_ROWS = [
  { name: 'none', row: null },
  { name: 'blank', row: { student: '', right: false, err: 'blank', manual: false } },
  { name: 'help', row: { student: '', right: false, err: 'help', manual: false } },
  { name: 'wrong', row: { student: 'ball', right: false, err: 'wrong', manual: false } },
  { name: 'rightWithHelp', row: { student: 'apple', right: true, err: 'help', manual: false } },
  { name: 'manual', row: { student: 'ball', right: false, err: 'review', manual: true } },
] as const;

const MOVES = ['review', 'lost'] as const;
type Move = (typeof MOVES)[number];
type StartKind = (typeof START_ROWS)[number];

const product = <T,>(items: readonly T[], size: number): T[][] =>
  size === 0 ? [[]] : product(items, size - 1).flatMap((rest) => items.map((item) => [...rest, item]));

const callReview = (db: Db, page: { lesson: typeof two; recorded: Map<number, string> }, n: number, now: Date) =>
  recordTurn(db, { feature: OFF, dataDir: '' }, page, n, now);

const T0 = new Date('2026-12-01T09:00:00');
const atStep = (i: number) => new Date(T0.getTime() + (i + 1) * 86_400_000);

type Row = {
  id: string; student: string; right: boolean; err: string;
  failCount: number; manual: boolean; ts: number; day: string;
};
type Receipt = { status: 'review'; updated: boolean; failCount: number };
type State = { rows: Row[]; aliases: Map<string, string>; checks: Map<string, number>; receipts: Receipt[] };
const emptyState = (): State => ({ rows: [], aliases: new Map(), checks: new Map(), receipts: [] });

const seedStart = (db: Db, kind: StartKind, linked: boolean): State => {
  if (!kind.row) return emptyState();
  const { student, right, err, manual } = kind.row;
  const id = 'old-1';
  const a = toAttempt({ source: 'homework', subject: 'english', skill: '拍照读题', question: 'Which is a fruit?', student, correct: 'apple', right, err }, T0, id);
  saveAttempts(db, [a]);
  if (manual) markReview(db, id, T0.getTime());
  const aliases = new Map<string, string>();
  if (linked) {
    db.prepare('INSERT INTO reading_sessions (id, attempt_id) VALUES (?,?)').run('reading-L0-1', id);
    aliases.set('reading-L0-1', id);
  }
  return { rows: [{ id, student, right, err, failCount: 1, manual, ts: T0.getTime(), day: localDay(T0) }], aliases, checks: new Map(), receipts: [] };
};

const touchCheck = (checks: Map<string, number>, r: Row) => {
  const next = new Map(checks);
  if (r.failCount === 1 && !next.has(r.id)) next.set(r.id, r.ts);
  return next;
};

const pushRow = (st: State, key: string, rows: Row[], next: Row, checks: Map<string, number>, updated: boolean): State => {
  const aliases = new Map(st.aliases).set(key, next.id);
  return { rows, aliases, checks, receipts: [...st.receipts, { status: 'review', updated, failCount: next.failCount }] };
};

const applySession = (st: State, key: string, session: Row, now: Date): State => {
  const checks = session.right ? touchCheck(st.checks, session) : st.checks;
  const next: Row = {
    ...session, right: false, err: 'review', manual: true,
    ts: session.right ? now.getTime() : session.ts, day: session.right ? localDay(now) : session.day,
  };
  return pushRow(st, key, st.rows.map((r) => (r.id === session.id ? next : r)), next, checks, true);
};

// Independent oracle for 记为待复习题 across new questions, repeated sessions, prior open mistakes, and all old row kinds.
const stepReview = (st: State, lessonId: string, n: number, now: Date): State => {
  const key = `reading-${lessonId}-${n}`;
  const session = st.rows.find((r) => r.id === (st.aliases.get(key) ?? key));
  if (session) return applySession(st, key, session, now);
  const prior = st.rows.find((r) => !r.right);
  if (!prior) {
    const next: Row = { id: key, student: '', right: false, err: 'review', failCount: 1, manual: true, ts: now.getTime(), day: localDay(now) };
    return pushRow(st, key, [...st.rows, next], next, st.checks, false);
  }
  const next: Row = { ...prior, right: false, err: 'review', manual: true, failCount: prior.failCount + 1, ts: now.getTime(), day: localDay(now) };
  return pushRow(st, key, st.rows.map((r) => (r.id === prior.id ? next : r)), next, touchCheck(st.checks, prior), true);
};

const sortedRows = (rows: Row[]) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
const snapshotRows = (db: Db, question: string): Row[] =>
  sortedRows(listAttempts(db, OFF).filter((a) => a.question === question)
    .map((a) => ({ id: a.id, student: a.student, right: a.right, err: a.err, failCount: a.failCount ?? 1, manual: Boolean(a.manual), ts: a.ts, day: a.day })));
const snapshotChecks = (db: Db) =>
  new Map((db.prepare('SELECT attempt_id, ts FROM attempt_checks').all() as { attempt_id: string; ts: number }[]).map((r) => [r.attempt_id, r.ts]));

const resetDb = (db: Db) => {
  db.exec('DELETE FROM attempts; DELETE FROM reading_sessions; DELETE FROM attempt_reviews; DELETE FROM attempt_stats; DELETE FROM attempt_checks; DELETE FROM knowledge');
};

const assertTrace = (db: Db, label: string, q1: State, q2: State, got1: Receipt[], got2: Receipt[]) => {
  expect(snapshotRows(db, 'Which is a fruit?'), label).toEqual(sortedRows(q1.rows));
  expect(got1, label).toEqual(q1.receipts);
  expect(snapshotRows(db, 'Which is a toy?'), label).toEqual(sortedRows(q2.rows));
  expect(got2, label).toEqual(q2.receipts);
  expect(snapshotChecks(db), label).toEqual(new Map([...q1.checks, ...q2.checks]));
  expect(db.prepare('SELECT count(*) AS n FROM knowledge').get(), label).toMatchObject({ n: 0 });
};

const playTrace = (db: Db, start: StartKind, linked: boolean, trace: readonly Move[]) => {
  resetDb(db);
  let [q1, q2] = [seedStart(db, start, linked), emptyState()];
  const pages = [0, 1].map((i) => ({ lesson: { ...two, id: `L${i}` }, recorded: new Map<number, string>() }));
  const got: [Receipt[], Receipt[]] = [[], []];
  trace.forEach((move, i) => {
    if (move === 'lost') return;
    const page = pages[i < 2 ? 0 : 1];
    q1 = stepReview(q1, page.lesson.id, 1, atStep(i));
    const r1 = callReview(db, page, 1, atStep(i));
    if (r1) got[0].push({ status: r1.status, updated: r1.updated, failCount: r1.failCount });
    q2 = stepReview(q2, page.lesson.id, 2, atStep(i));
    const r2 = callReview(db, page, 2, atStep(i));
    if (r2) got[1].push({ status: r2.status, updated: r2.updated, failCount: r2.failCount });
  });
  assertTrace(db, `${start.name}/${linked ? 'same' : 'other'}/${trace.join(',')}`, q1, q2, got[0], got[1]);
};

const runAll = (db: Db) => {
  const traces = product(MOVES, 4);
  const cases = START_ROWS.flatMap((start) => (start.row ? [true, false] : [false]).map((linked) => ({ start, linked })));
  cases.forEach(({ start, linked }) => traces.forEach((trace) => playTrace(db, start, linked, trace)));
};

it('reading.receipt.source: review across old rows, sessions and two questions never double-saves, drops student/manual or writes vocabulary', { meta: { guards: ['R189.2', 'R191.1', 'R204.2', 'R209.3'] }, timeout: 30_000 }, () => {
  const db = openDb(':memory:');
  try {
    runAll(db);
    resetDb(db);
    seedStart(db, START_ROWS[3], true);
    db.prepare('INSERT INTO deleted_attempts (id) VALUES (?)').run('old-1');
    expect(callReview(db, { lesson: { ...two, id: 'L0' }, recorded: new Map() }, 1, atStep(0))).toBeNull();
  } finally { db.close(); }
});
