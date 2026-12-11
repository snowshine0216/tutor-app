// Pure: grading eval metrics per model × effort over every case and repeat (docs/SPEC-qa.md Rule 4), weighted by harm:
// a silent misread (wrong, and sure enough to skip "我看到你写的是…，对吗？") is the worst outcome for her.
import { CONFIRM_BELOW, needsConfirm } from '@tutor/shared';
import { readingKey } from '../../../backend/src/lab/compare';
import type { Truth } from './truth';

/** What scoring needs from a case's truth: the real set's Lab labels have no marks, the synthetic set's do. */
export type EvalTruth = Pick<Truth, 'case' | 'skipped'> & { items: readonly Pick<Truth['items'][number], 'n' | 'part' | 'answer'>[] };

export type Reading = { n?: number; part?: string; student_answer: string; read_confidence?: number };
export type CaseRun = {
  case: string; model: string; effort: string; repeat: number; ok: boolean;
  latencyMs: number; cost: number; currency: string; items: readonly Reading[];
};
export type Metrics = {
  model: string; effort: string; runs: number; failed: number;
  blanks: number; correct: number; accuracy: number; silentMisreads: number; silentMisreadRate: number;
  confirmRate: number; guessedSkipped: number; extra: number; missed: number;
  /** Share of blanks read the same way in every repeat; null when no case ran more than once. */
  agreement: number | null;
  p50Ms: number; p90Ms: number; costPerSheet: number; currency: string;
};

const EFFORT_ORDER = ['off', 'low', 'medium', 'high'];
const key = (n: number | undefined, part?: string) => `${n ?? '?'}|${part ?? ''}`;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const ratio = (a: number, b: number) => (b ? a / b : 0);

export const percentile = (xs: readonly number[], p: number): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : 0;
};

type RunScore = { blanks: number; correct: number; silent: number; guessed: number; extra: number; missed: number; doubtful: number; read: number };

// Each truth blank with the reading it is scored against. A blank with a part (算式 / 答) matches by n + part. A Lab
// label has no parts: it is one model's item list in order (web/src/lab/view.ts truthFromColumn), so the two steps of
// a question are two blanks with the same n, matched by n and their order among the items with that n.
const ordinal = (xs: readonly { n?: number }[], i: number) => xs.slice(0, i).filter((p) => p.n === xs[i].n).length;
const pair = (t: EvalTruth, items: readonly Reading[]) => {
  const byPart = t.items.some((b) => b.part);
  const keyOf = (xs: readonly { n?: number; part?: string }[], i: number) => (byPart ? key(xs[i].n, xs[i].part) : `${xs[i].n ?? '?'}#${ordinal(xs, i)}`);
  const got = new Map(items.map((it, i) => [keyOf(items, i), it] as const));
  return t.items.map((b, i) => ({ b, it: got.get(keyOf(t.items, i)) }));
};

const scoreRun = (t: EvalTruth, r: CaseRun): RunScore => {
  const items = r.ok ? r.items : [];
  const scored = pair(t, items);
  const wrong = scored.filter(({ b, it }) => it && readingKey(it.student_answer) !== readingKey(b.answer));
  const known = new Set(t.items.map((b) => b.n));
  return {
    blanks: t.items.length,
    correct: scored.filter(({ b, it }) => it && readingKey(it.student_answer) === readingKey(b.answer)).length,
    silent: wrong.filter(({ it }) => (it?.read_confidence ?? 0) >= CONFIRM_BELOW).length,
    guessed: new Set(items.filter((it) => it.n !== undefined && t.skipped.includes(it.n)).map((it) => it.n)).size,
    extra: items.filter((it) => it.n === undefined || (!known.has(it.n) && !t.skipped.includes(it.n))).length,
    missed: scored.filter(({ it }) => !it).length,
    doubtful: items.filter(needsConfirm).length,
    read: items.length,
  };
};

// For each case run more than once: [blanks read identically in every repeat, blanks].
const agreementOf = (truths: ReadonlyMap<string, EvalTruth>, runs: readonly CaseRun[]): number | null => {
  const byCase = [...Map.groupBy(runs, (r) => r.case)].filter(([, rs]) => rs.length > 1);
  if (!byCase.length) return null;
  const counts = byCase.map(([c, rs]) => {
    const t = truths.get(c) as EvalTruth;
    const readings = rs.map((r) => pair(t, r.ok ? r.items : []).map(({ it }) => (it ? readingKey(it.student_answer) : '∅')));
    const same = t.items.filter((_, i) => new Set(readings.map((rd) => rd[i])).size === 1).length;
    return [same, t.items.length];
  });
  return ratio(sum(counts.map(([s]) => s)), sum(counts.map(([, n]) => n)));
};

const rowOf = (truths: ReadonlyMap<string, EvalTruth>, runs: readonly CaseRun[]): Metrics => {
  const s = runs.map((r) => scoreRun(truths.get(r.case) as EvalTruth, r));
  const total = (f: keyof RunScore) => sum(s.map((x) => x[f]));
  const latencies = runs.filter((r) => r.ok).map((r) => r.latencyMs);
  return {
    model: runs[0].model, effort: runs[0].effort, runs: runs.length, failed: runs.filter((r) => !r.ok).length,
    blanks: total('blanks'), correct: total('correct'), accuracy: ratio(total('correct'), total('blanks')),
    silentMisreads: total('silent'), silentMisreadRate: ratio(total('silent'), total('blanks')),
    confirmRate: ratio(total('doubtful'), total('read')), guessedSkipped: total('guessed'), extra: total('extra'), missed: total('missed'),
    agreement: agreementOf(truths, runs),
    p50Ms: percentile(latencies, 0.5), p90Ms: percentile(latencies, 0.9),
    costPerSheet: ratio(sum(runs.map((r) => r.cost)), runs.length), currency: runs[0].currency,
  };
};

export const metrics = (set: readonly EvalTruth[], runs: readonly CaseRun[]): Metrics[] => {
  const truths = new Map(set.map((t) => [t.case, t] as const));
  const scored = runs.filter((r) => truths.has(r.case));
  return [...Map.groupBy(scored, (r) => `${r.model}\u0000${r.effort}`).values()].map((rs) => rowOf(truths, rs))
    .sort((a, b) => a.model.localeCompare(b.model) || EFFORT_ORDER.indexOf(a.effort) - EFFORT_ORDER.indexOf(b.effort));
};
