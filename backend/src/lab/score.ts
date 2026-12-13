// Pure: score a model's readings against the parent's ground truth, and aggregate fixture runs.
import { pairItems } from '@tutor/shared';
import { readingKey } from './compare';

export type TruthItem = { n: number; part?: string; question?: string; answer: string };
type Reading = { n?: number; part?: string; question?: string; student_answer: string };
export type ItemScore = { at: number | null; key: string; n: number; part?: string; expected: string; got: string | null; ok: boolean };
export type RunScore = { correct: number; total: number; accuracy: number; extra: number; items: ItemScore[] };

// The steps of a word problem share n, so items are paired by step (shared/src/items.ts), not by n alone (T51b); blanks
// that share a number pair by matching answer first, since a model may list them in another order (R63).
const sameAnswer = (t: TruthItem, r: Reading) => readingKey(r.student_answer) === readingKey(t.answer);
export const scoreRun = (truth: readonly TruthItem[], items: readonly Reading[]): RunScore => {
  const pairs = pairItems(truth, items, sameAnswer);
  const scored = pairs.map(({ key, at, expected: t, reading }): ItemScore => {
    const g = reading?.student_answer ?? null;
    return { key, at, n: t.n, ...(t.part ? { part: t.part } : {}), expected: t.answer, got: g, ok: g !== null && readingKey(g) === readingKey(t.answer) };
  });
  const correct = scored.filter((s) => s.ok).length;
  const used = pairs.filter((p) => p.at !== null).length;
  return {
    correct, total: truth.length, accuracy: truth.length ? correct / truth.length : 0,
    extra: items.length - used, items: scored,
  };
};

type RunRow = { model: string; effort: string; accuracy: number | null; latencyMs: number; cost: number; currency: string; ok: boolean };
export type Stat = { model: string; effort: string; runs: number; failed: number; accuracy: number; latencyMs: number; cost: number; currency: string };

const EFFORT_ORDER = ['off', 'low', 'medium', 'high'];
const avg = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

const statOf = (rows: readonly RunRow[]): Stat => {
  const ok = rows.filter((r) => r.ok);
  return {
    model: rows[0].model, effort: rows[0].effort, runs: rows.length, failed: rows.length - ok.length,
    accuracy: avg(rows.map((r) => (r.ok ? r.accuracy ?? 0 : 0))),
    latencyMs: avg(ok.map((r) => r.latencyMs)), // failures have no meaningful latency
    cost: avg(rows.map((r) => r.cost)), // failed attempts still cost money
    currency: rows[0].currency,
  };
};

export const aggregate = (rows: readonly RunRow[]): Stat[] => {
  const groups = Map.groupBy(rows, (r) => `${r.model}\u0000${r.effort}`);
  return [...groups.values()].map(statOf).sort((a, b) =>
    a.model.localeCompare(b.model) || EFFORT_ORDER.indexOf(a.effort) - EFFORT_ORDER.indexOf(b.effort));
};
