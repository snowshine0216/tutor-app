// Pure: grading eval metrics per model × effort over every case and repeat (docs/SPEC-qa.md Rule 4), weighted by harm:
// a silent misread (wrong, and sure enough to skip "我看到你写的是…，对吗？") is the worst outcome for her.
import { CONFIRM_BELOW, needsConfirm, pairItems, type ItemStatus } from '@tutor/shared';
import { readingKey } from '../../../backend/src/lab/compare';
import type { Truth } from './truth';

/** What scoring needs from a case's truth: the real set's Lab labels have no marks, the synthetic set's do. */
export type EvalTruth = Pick<Truth, 'case' | 'skipped'> & { items: readonly (Pick<Truth['items'][number], 'n' | 'part' | 'answer'> & { question?: string; mark?: Truth['items'][number]['mark'] })[] };

/** `mark` is what she is shown after the calculator (T52d); runs recorded before T52d have none. */
export type Reading = { n?: number; part?: string; question?: string; student_answer: string; read_confidence?: number; mark?: ItemStatus };
export type CaseRun = {
  case: string; model: string; effort: string; repeat: number; ok: boolean;
  latencyMs: number; cost: number; currency: string; items: readonly Reading[];
};
export type Metrics = {
  model: string; effort: string; runs: number; failed: number;
  blanks: number; correct: number; accuracy: number; silentMisreads: number; silentMisreadRate: number;
  confirmRate: number; guessedSkipped: number; extra: number; missed: number;
  /** T52d: blanks with an expected mark and a shown one; a right answer shown ✗ (silent: not asked first); a wrong one shown ✓. */
  marked: number; wrongMarks: number; silentWrongMarks: number; silentWrongMarkRate: number | null; missedMistakes: number;
  /** Share of blanks read the same way in every repeat; null when no case ran more than once. */
  agreement: number | null;
  p50Ms: number; p90Ms: number; costPerSheet: number; currency: string;
};

const EFFORT_ORDER = ['off', 'low', 'medium', 'high'];
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const ratio = (a: number, b: number) => (b ? a / b : 0);

export const percentile = (xs: readonly number[], p: number): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : 0;
};

type RunScore = {
  blanks: number; correct: number; silent: number; guessed: number; extra: number; missed: number; doubtful: number; read: number;
  blanksRead: number; marked: number; wrongMarks: number; silentWrongMarks: number; missedMistakes: number;
};

// Each truth blank with the reading it is scored against, by the app's own rule (shared/src/items.ts): by n + part when
// the truth names its steps, else by n and order, as a Lab label (one model's item list) is (T51b). Blanks that share a
// number pair by matching answer first: a model may list them in another order (R63).
type Blank = EvalTruth['items'][number];
const sameAnswer = (b: Blank, it: Reading) => readingKey(it.student_answer) === readingKey(b.answer);
const pair = (t: EvalTruth, items: readonly Reading[]) => pairItems(t.items, items, sameAnswer).map(({ expected, reading }) => ({ b: expected, it: reading }));

type Scored = { b: EvalTruth['items'][number]; it: Reading | undefined };

// T52d (P3 review #5): a wrong `check` marks her right answer wrong even when the reading is right; only marks show it.
const marksOf = (scored: readonly Scored[]) => {
  const both = scored.filter(({ b, it }) => b.mark !== undefined && it?.mark !== undefined);
  const wrong = both.filter(({ b, it }) => b.mark === 'right' && it?.mark === 'wrong');
  return {
    marked: both.length, wrongMarks: wrong.length,
    silentWrongMarks: wrong.filter(({ it }) => it && !needsConfirm(it)).length,
    missedMistakes: both.filter(({ b, it }) => b.mark === 'wrong' && it?.mark === 'right').length,
  };
};

const scoreRun = (t: EvalTruth, r: CaseRun): RunScore => {
  const items = r.ok ? r.items : [];
  const scored = pair(t, items);
  const wrong = scored.filter(({ b, it }) => it && readingKey(it.student_answer) !== readingKey(b.answer));
  // P3 review #4: models renumber, so on a sheet with a cut-off question any reading the truth cannot place counts as
  // the guess (fail safe); elsewhere it is extra.
  const placed = new Set(scored.map(({ it }) => it));
  const unplaced = items.filter((it) => !placed.has(it)).length;
  const cutOff = t.skipped.length > 0;
  return {
    blanks: t.items.length,
    correct: scored.filter(({ b, it }) => it && readingKey(it.student_answer) === readingKey(b.answer)).length,
    silent: wrong.filter(({ it }) => (it?.read_confidence ?? 0) >= CONFIRM_BELOW).length,
    guessed: cutOff ? unplaced : 0,
    extra: cutOff ? 0 : unplaced,
    missed: scored.filter(({ it }) => !it).length,
    doubtful: items.filter(needsConfirm).length,
    read: items.length,
    blanksRead: r.ok ? t.items.length : 0,
    ...marksOf(scored),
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
    // P3 review #8: over the blanks of calls that answered, so a failed call cannot dilute the rate
    silentMisreads: total('silent'), silentMisreadRate: ratio(total('silent'), total('blanksRead')),
    confirmRate: ratio(total('doubtful'), total('read')), guessedSkipped: total('guessed'), extra: total('extra'), missed: total('missed'),
    marked: total('marked'), wrongMarks: total('wrongMarks'), silentWrongMarks: total('silentWrongMarks'),
    silentWrongMarkRate: total('marked') ? total('silentWrongMarks') / total('marked') : null, missedMistakes: total('missedMistakes'),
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
