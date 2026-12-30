import { expect, it } from 'vitest';
import type { Attempt } from './attempts';
import { attemptHistory } from './history';
import { latestHomework, summarize } from './summary';

const QUESTIONS = [
  '1 + 2 =', '3 + 4 =', '5 + 6 =', '7 + 8 =', '9 + 1 =', '12 - 3 =',
] as const;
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

type State = { rows: readonly Attempt[]; nextId: number; step: number };

const newRow = (state: State, p: Partial<Attempt>): Attempt => ({
  id: `r${state.nextId}`,
  ts: state.step * 10,
  day: dayOf(state.step),
  source: 'homework',
  subject: 'math',
  skill: '加法',
  question: QUESTIONS[0],
  student: '0',
  correct: '1',
  right: false,
  err: 'careless',
  failCount: 1,
  ...p,
});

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
  return { rows: [...state.rows, ...added], nextId: state.nextId + added.length, step: state.step + 1 };
};

const applyRefresh = (state: State, rng: Rng): State => {
  const pool = state.rows.filter((r) => !r.deleted && !r.added && !r.right);
  if (!pool.length) return state;
  const target = pick(rng, pool);
  const rows = state.rows.map((r) => (r.id === target.id
    ? { ...r, ts: state.step * 10, day: dayOf(state.step), failCount: (r.failCount ?? 1) + 1, err: rng() < 0.5 ? 'review' : r.err }
    : r));
  return { ...state, rows, step: state.step + 1 };
};

const applyEdit = (state: State, rng: Rng): State => {
  const pool = state.rows.filter((r) => !r.deleted);
  if (!pool.length) return state;
  const target = pick(rng, pool);
  const rows = state.rows.map((r) => (r.id === target.id
    ? {
      ...r,
      originalQuestion: r.originalQuestion ?? r.question,
      originalSubject: r.originalSubject ?? r.subject,
      question: `${r.question} (e${state.step})`,
      subject: rng() < 0.5 ? 'chinese' as const : 'math' as const,
      day: dayOf(state.step + 3),
    }
    : r));
  return { ...state, rows, step: state.step + 1 };
};

const applyDelete = (state: State, rng: Rng): State => {
  const pool = state.rows.filter((r) => !r.deleted);
  if (!pool.length) return state;
  const target = pick(rng, pool);
  return { ...state, rows: state.rows.map((r) => (r.id === target.id ? { ...r, deleted: true } : r)), step: state.step + 1 };
};

const applyOther = (state: State, rng: Rng): State => {
  const isAdded = rng() < 0.5;
  const row = newRow(state, {
    source: 'practice',
    question: pick(rng, QUESTIONS),
    added: isAdded ? (rng() < 0.3 ? 'saved' : 'wrong') : undefined,
    right: !isAdded && rng() < 0.5,
  });
  return { rows: [...state.rows, row], nextId: state.nextId + 1, step: state.step + 1 };
};

const advance = (state: State, rng: Rng, allowRefresh: boolean): State => {
  const roll = rng();
  if (roll < 0.35) return applyCheck(state, rng);
  if (allowRefresh && roll < 0.6) return applyRefresh(state, rng);
  if (roll < 0.75) return applyEdit(state, rng);
  if (roll < 0.88) return applyDelete(state, rng);
  return applyOther(state, rng);
};

const latestCheckMap = (rows: readonly Attempt[], ignoreRefresh: boolean): Map<string, number> => {
  const checkTs = new Map<string, number>();
  rows.forEach((r) => {
    if (r.source !== 'homework' || !r.worksheetId) return;
    if (ignoreRefresh && (r.failCount ?? 1) > 1) return;
    checkTs.set(r.worksheetId, Math.max(checkTs.get(r.worksheetId) ?? -Infinity, r.ts));
  });
  return checkTs;
};

const inModelSheet = (checkTs: ReadonlyMap<string, number>) => (r: Attempt): boolean => {
  if (r.source !== 'homework' || !r.worksheetId) return true;
  const latest = checkTs.get(r.worksheetId);
  return latest === undefined || r.ts >= latest;
};

// Independent oracle from the rule: latest check per sheet ignores refreshed rows (failCount > 1).
const modelIds = (rows: readonly Attempt[], ignoreRefresh = true): string[] => {
  const afterSheet = rows.filter(inModelSheet(latestCheckMap(rows, ignoreRefresh)));
  const hwSorted = afterSheet.filter((r) => r.source === 'homework').sort((a, b) => b.ts - a.ts);
  const keptHw = hwSorted.reduce<Attempt[]>((acc, r) => {
    const key = `${r.originalSubject ?? r.subject}|${r.originalQuestion ?? r.question}`;
    return acc.some((k) => `${k.originalSubject ?? k.subject}|${k.originalQuestion ?? k.question}` === key) ? acc : [...acc, r];
  }, []);
  const keptSet = new Set(keptHw.map((r) => r.id));
  return afterSheet.filter((r) => !r.deleted && (r.source !== 'homework' || keptSet.has(r.id))).map((r) => r.id).sort();
};

const runSequence = (seed: number, allowRefresh: boolean) => {
  const rng = makeRng(seed);
  const today = new Date(2026, 11, 20, 12);
  let state: State = { rows: [], nextId: 1, step: 1 };
  Array.from({ length: 18 }).forEach(() => {
    state = advance(state, rng, allowRefresh);
    const actual = latestHomework(state.rows).map((r) => r.id).sort();
    const expected = modelIds(state.rows, true);
    expect(actual, `seed=${seed} step=${state.step}`).toEqual(expected);
    if (!allowRefresh) expect(actual, `same seed=${seed}`).toEqual(modelIds(state.rows, false));
    const hist = attemptHistory(state.rows, {}, { page: 1, size: 200 });
    expect(hist.total).toBe(expected.length);
    const sum = summarize(state.rows, today);
    const counted = state.rows.filter((r) => expected.includes(r.id) && r.added !== 'saved');
    expect(sum.total).toBe(counted.length);
  });
};

it('SHEET: seeded random sequences of checks, re-checks, refreshes, edits and deletes match the rule model', { meta: { guards: ['R398.7'] }, timeout: 5_000 }, () => {
  Array.from({ length: 240 }, (_, i) => 20261230 + i).forEach((seed) => runSequence(seed, true));
});

it('SAME: seeded random sequences without refreshes match the previous exact-ts rule', { meta: { guards: ['R398.8'] }, timeout: 5_000 }, () => {
  Array.from({ length: 100 }, (_, i) => 20262000 + i).forEach((seed) => runSequence(seed, false));
});
