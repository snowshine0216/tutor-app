import { expect, it } from 'vitest';
import type { Attempt } from './attempts';
import { attemptHistory } from './history';
import { latestHomework, summarize } from './summary';

const QUESTIONS = ['1 + 2 =', '3 + 4 =', '5 + 6 =', '7 + 8 =', '9 + 1 =', '12 - 3 ='] as const;
const SHEETS = ['ws-a', 'ws-b'] as const;

type Rng = () => number;
const makeRng = (seed: number): Rng => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    const t = Math.imul(s ^ (s >>> 15), 1 | s);
    return ((t ^ (t + Math.imul(t ^ (t >>> 7), 61 | t))) >>> 0) / 4294967296;
  };
};
const pick = <T,>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
const dayOf = (step: number) => `2026-12-${String(1 + (step % 28)).padStart(2, '0')}`;

// Event memory tracks each row's originating check and last activity without ever reading ts, checkTs or failCount.
type RowMeta = {
  id: string; ws?: string; originCheck: number; lastActivity: number;
  origKey: string; deleted: boolean; isHw: boolean;
};
type State = {
  rows: readonly Attempt[];
  meta: ReadonlyMap<string, RowMeta>;
  latestCheck: ReadonlyMap<string, number>;
  nextId: number;
  step: number;
  allRefreshedHits: number;
};

const origKeyOf = (r: { subject: string; question: string }) => `${r.subject}|${r.question}`;

const newRow = (state: State, p: Partial<Attempt>): Attempt => ({
  id: `r${state.nextId}`, ts: state.step * 10, day: dayOf(state.step),
  source: 'homework', subject: 'math', skill: '加法', question: QUESTIONS[0],
  student: '0', correct: '1', right: false, err: 'careless', failCount: 1, ...p,
});

const withMeta = (prev: ReadonlyMap<string, RowMeta>, entries: readonly RowMeta[]) => {
  const next = new Map(prev);
  entries.forEach((m) => next.set(m.id, m));
  return next;
};

const applyCheck = (state: State, rng: Rng): State => {
  const ws = pick(rng, SHEETS);
  const count = 1 + Math.floor(rng() * 3);
  const chosen = [...new Set(Array.from({ length: count }, () => pick(rng, QUESTIONS)))];
  const added = chosen.map((question, i) => {
    const right = rng() < 0.4;
    return newRow({ ...state, nextId: state.nextId + i }, {
      worksheetId: ws, question, right, student: right ? 'ok' : 'bad', err: right ? '' : 'careless',
    });
  });
  const metas: RowMeta[] = added.map((r) => ({
    id: r.id, ws, originCheck: state.step, lastActivity: state.step, origKey: origKeyOf(r), deleted: false, isHw: true,
  }));
  const latestCheck = new Map(state.latestCheck);
  latestCheck.set(ws, state.step);
  return { ...state, rows: [...state.rows, ...added], meta: withMeta(state.meta, metas), latestCheck, nextId: state.nextId + added.length, step: state.step + 1 };
};

const refreshIds = (state: State, ids: ReadonlySet<string>, rng: Rng, touchOnly: boolean): State => {
  const rows = state.rows.map((r) => (ids.has(r.id)
    ? {
      ...r, checkTs: r.checkTs ?? r.ts, ts: state.step * 10, day: dayOf(state.step),
      failCount: touchOnly ? (r.failCount ?? 1) : (r.failCount ?? 1) + 1,
      err: rng() < 0.5 ? 'review' : r.err,
    }
    : r));
  const updated = [...ids].map((id) => ({ ...state.meta.get(id)!, lastActivity: state.step }));
  return { ...state, rows, meta: withMeta(state.meta, updated), step: state.step + 1 };
};

const applyRefreshOne = (state: State, rng: Rng): State => {
  const pool = state.rows.filter((r) => !r.deleted && !r.added);
  if (!pool.length) return state;
  const target = pick(rng, pool);
  const touchOnly = target.right && rng() < 0.5;
  return refreshIds(state, new Set([target.id]), rng, touchOnly);
};

// Explicitly refresh every remaining row of the newest check of a sheet (reproduces fault 1 pattern).
const applyRefreshAllNewest = (state: State, rng: Rng): State => {
  const ws = pick(rng, SHEETS);
  const latest = state.latestCheck.get(ws);
  if (latest === undefined) return state;
  const targets = state.rows.filter((r) => {
    const m = state.meta.get(r.id)!;
    return !m.deleted && m.ws === ws && m.originCheck === latest;
  });
  if (!targets.length) return state;
  const ids = new Set(targets.map((r) => r.id));
  const next = refreshIds(state, ids, rng, false);
  return { ...next, allRefreshedHits: next.allRefreshedHits + 1 };
};

const applyEdit = (state: State, rng: Rng): State => {
  const pool = state.rows.filter((r) => !r.deleted);
  if (!pool.length) return state;
  const target = pick(rng, pool);
  const rows = state.rows.map((r) => (r.id === target.id
    ? {
      ...r, originalQuestion: r.originalQuestion ?? r.question, originalSubject: r.originalSubject ?? r.subject,
      question: `${r.question} (e${state.step})`, subject: rng() < 0.5 ? 'chinese' as const : 'math' as const, day: dayOf(state.step + 3),
    }
    : r));
  return { ...state, rows, step: state.step + 1 };
};

const applyDelete = (state: State, rng: Rng): State => {
  const pool = state.rows.filter((r) => !r.deleted);
  if (!pool.length) return state;
  const target = pick(rng, pool);
  const meta = withMeta(state.meta, [{ ...state.meta.get(target.id)!, deleted: true }]);
  return { ...state, rows: state.rows.map((r) => (r.id === target.id ? { ...r, deleted: true } : r)), meta, step: state.step + 1 };
};

const applyOther = (state: State, rng: Rng): State => {
  const isAdded = rng() < 0.5;
  const row = newRow(state, {
    source: 'practice', question: pick(rng, QUESTIONS),
    added: isAdded ? (rng() < 0.3 ? 'saved' : 'wrong') : undefined, right: !isAdded && rng() < 0.5,
  });
  const m: RowMeta = { id: row.id, originCheck: state.step, lastActivity: state.step, origKey: origKeyOf(row), deleted: false, isHw: false };
  return { ...state, rows: [...state.rows, row], meta: withMeta(state.meta, [m]), nextId: state.nextId + 1, step: state.step + 1 };
};

const advance = (state: State, rng: Rng, allowRefresh: boolean): State => {
  const roll = rng();
  if (roll < 0.32) return applyCheck(state, rng);
  if (allowRefresh && roll < 0.48) return applyRefreshAllNewest(state, rng);
  if (allowRefresh && roll < 0.64) return applyRefreshOne(state, rng);
  if (roll < 0.78) return applyEdit(state, rng);
  if (roll < 0.90) return applyDelete(state, rng);
  return applyOther(state, rng);
};

// Pure event-memory oracle: uses only originCheck, latestCheck and lastActivity (never ts, checkTs or failCount).
const oracleIds = (state: State): string[] => {
  const metas = [...state.meta.values()];
  const survived = metas.filter((m) => {
    if (!m.isHw || !m.ws) return true;
    const latest = state.latestCheck.get(m.ws);
    return latest === undefined || m.originCheck === latest || m.lastActivity >= latest;
  });
  const hwSorted = survived.filter((m) => m.isHw).sort((a, b) => b.lastActivity - a.lastActivity);
  const keptHw = hwSorted.reduce<RowMeta[]>((acc, m) => (acc.some((k) => k.origKey === m.origKey) ? acc : [...acc, m]), []);
  const keptSet = new Set(keptHw.map((m) => m.id));
  return survived.filter((m) => !m.deleted && (!m.isHw || keptSet.has(m.id))).map((m) => m.id).sort();
};

const runSequence = (seed: number, allowRefresh: boolean): number => {
  const rng = makeRng(seed);
  const today = new Date(2026, 11, 20, 12);
  let state: State = { rows: [], meta: new Map(), latestCheck: new Map(), nextId: 1, step: 1, allRefreshedHits: 0 };
  Array.from({ length: 18 }).forEach(() => {
    state = advance(state, rng, allowRefresh);
    const actual = latestHomework(state.rows).map((r) => r.id).sort();
    const expected = oracleIds(state);
    expect(actual, `seed=${seed} step=${state.step}`).toEqual(expected);
    expect(attemptHistory(state.rows, {}, { page: 1, size: 200 }).total).toBe(expected.length);
    const counted = state.rows.filter((r) => expected.includes(r.id) && r.added !== 'saved');
    expect(summarize(state.rows, today).total).toBe(counted.length);
  });
  return state.allRefreshedHits;
};

it('SHEET: seeded random sequences of checks, re-checks, refreshes, edits and deletes match the rule model', { meta: { guards: ['R398.7'] }, timeout: 5_000 }, () => {
  const hits = Array.from({ length: 260 }, (_, i) => 20261230 + i).reduce((sum, seed) => sum + runSequence(seed, true), 0);
  expect(hits).toBeGreaterThan(200);
});

it('SAME: seeded random sequences without refreshes match the previous exact-ts rule', { meta: { guards: ['R398.8'] }, timeout: 5_000 }, () => {
  Array.from({ length: 100 }, (_, i) => 20262000 + i).forEach((seed) => runSequence(seed, false));
});
