import { OFF } from '../figures/feature';
import { expect, it } from 'vitest';
import { openDb, type Db } from '../store/db';
import { recordTurn } from './reading';
import { lesson } from './reading-fixture';
import { listAttempts } from './attempts';

const observations = {
  right: { kind: 'answer', right: true, answer: 'cousin' },
  wrong: { kind: 'answer', right: false, answer: 'uncle' },
  help: { kind: 'help' }, review: { kind: 'review' },
} as const;
const moves = ['right', 'wrong', 'help', 'review', 'newLesson'] as const;
type Move = typeof moves[number];
const traces = (length: number): Move[][] => length === 0 ? [[]]
  : traces(length - 1).flatMap(prefix => moves.map(move => [...prefix, move]));

// A cell is the next stored outcome. A dash means no write or receipt.
const table = {
  empty:    { right: '-', wrong: 'wrong', help: 'blank', review: 'blank' },
  solved:   { right: '-', wrong: '-', help: 'help', review: 'help' },
  blank:    { right: 'help', wrong: 'wrong', help: '-', review: 'blank' },
  wrong:    { right: '-', wrong: '-', help: '-', review: 'wrong' },
  help:     { right: '-', wrong: '-', help: '-', review: 'help' },
  previous: { right: '-', wrong: 'wrong', help: '-', review: 'blank' },
} as const;
type Outcome = 'wrong' | 'blank' | 'help';
type Model = { current?: Outcome; previous?: Outcome; solved?: boolean; manual?: boolean; resolved: number };
const transition = (m: Model, move: Move): { model: Model; receipt: string | null } => {
  if (move === 'newLesson') {
    const closed = m.current === 'help' && !m.manual;
    const previous = closed ? m.previous : m.current ?? m.previous;
    return { model: { previous, manual: m.manual, resolved: m.resolved + Number(closed) }, receipt: null };
  }
  const state = m.current ?? (m.solved ? 'solved' : m.previous ? 'previous' : 'empty');
  const cell = table[state][move];
  const solved = m.solved || move === 'right';
  if (cell === '-') return { model: { ...m, solved }, receipt: null };
  const manual = m.manual || move === 'review';
  const separate = state === 'solved' && move === 'help';
  const current = separate ? cell : m.previous === 'wrong' ? 'wrong' : cell;
  const model = { ...m, current, solved, manual, previous: separate ? m.previous : undefined };
  const receipt = manual ? 'review' : current === 'help' ? 'resolved' : current === 'blank' ? 'help' : 'wrong';
  return { model, receipt };
};
const errors = (m: Model) => [
  ...Array.from({ length: m.resolved }, () => 'help'),
  ...[m.previous, m.current].flatMap(row => row ? [m.manual ? 'review' : row] : []),
].sort();

const page = (id: number) => ({ lesson: { ...lesson, id: String(id) }, turns: [], solved: new Map<number, string>() });
const check = (db: Db, trace: Move[]) => {
  db.exec('DELETE FROM attempts');
  const start = { model: { resolved: 0 } as Model, session: page(0) };
  trace.reduce(({ model, session }, move, i) => {
    const expected = transition(model, move);
    const next = move === 'newLesson' ? page(i + 1) : session;
    const receipt = move === 'newLesson' ? null : recordTurn(db, { feature: OFF, dataDir: '' }, session, 1, observations[move])?.status ?? null;
    const rows = listAttempts(db, OFF).map(a => a.err).sort();
    expect({ rows, receipt }, trace.slice(0, i + 1).join(' ')).toEqual({ rows: errors(expected.model), receipt: expected.receipt });
    return { model: expected.model, session: next };
  }, start);
};

it('manual provenance matches all 625 four-move traces and their prefixes', () => {
  const db = openDb(':memory:');
  try {
    const sequences = traces(4);
    expect(sequences).toHaveLength(625);
    sequences.forEach(trace => check(db, trace));
  } finally { db.close(); }
});

it.each([' 粗心 ', 'right', 'help', 'blank', ''])('parent edit preserves %j independently of verdict and review', err => {
  const db = openDb(':memory:');
  try {
    const figures = { feature: OFF, dataDir: '' };
    const first = page(0);
    recordTurn(db, figures, first, 1, observations.wrong);
    recordTurn(db, figures, first, 1, observations.review);
    db.exec('DELETE FROM attempt_reviews');
    db.prepare('UPDATE attempts SET err=?').run(err);
    const next = page(1);
    const receipt = recordTurn(db, figures, next, 1, { ...observations.wrong, answer: 'brother' });
    expect(receipt?.status).toBe('wrong');
    expect(listAttempts(db, OFF)).toMatchObject([{ student: 'uncle', right: false, manual: false, err, failCount: 2 }]);
    expect(recordTurn(db, figures, next, 1, observations.review)?.status).toBe('review');
    expect(listAttempts(db, OFF)).toMatchObject([{ manual: true, err: 'review' }]);
  } finally { db.close(); }
});
