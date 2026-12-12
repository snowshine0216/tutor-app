// Pure: what an eval run writes (eval.json), the baselines a live run gives (qa/evals/baselines/, committed by the
// parent: S4), and a run compared with the baselines of its own set (docs/SPEC-qa.md Rule 4).
import { compare, type Comparison, type Gates } from './compare';
import { metrics, type CaseRun, type EvalTruth, type Metrics } from './metrics';

export type Noise = {
  model: string; effort: string; repeats: number; accuracyRange: number | null; silentMisreadRange: number | null;
  /** T52d; absent in baselines recorded before marks were measured. */
  silentWrongMarkRange?: number | null;
};
export type EvalFile = {
  suite: string; set: string; mode: string; sha: string; dirty: boolean; at: string; spentCny: number;
  metrics: Metrics[]; noise: Noise[]; runs: CaseRun[]; notes: string[];
};
export type Baseline = { suite: string; set: string; model: string; effort: string; sha: string; at: string; metrics: Metrics; noise: Noise | null };

const range = (xs: readonly number[]) => Math.max(...xs) - Math.min(...xs);

/** Per model × effort: how far accuracy and the silent misread rate move from one repeat to the next. */
export const noiseOf = (set: readonly EvalTruth[], runs: readonly CaseRun[]): Noise[] =>
  [...Map.groupBy(runs, (r) => `${r.model}\u0000${r.effort}`).values()].map((rs) => {
    const byRepeat = [...Map.groupBy(rs, (r) => r.repeat).values()].map((group) => metrics(set, group)[0]);
    const spread = (f: (m: Metrics) => number) => (byRepeat.length > 1 ? range(byRepeat.map(f)) : null);
    const marked = byRepeat.some((m) => m.marked > 0);
    return {
      model: rs[0].model, effort: rs[0].effort, repeats: byRepeat.length, accuracyRange: spread((m) => m.accuracy), silentMisreadRange: spread((m) => m.silentMisreadRate),
      silentWrongMarkRange: marked ? spread((m) => m.silentWrongMarkRate ?? 0) : null,
    };
  });

export const baselineFile = (b: Pick<Baseline, 'suite' | 'set' | 'model' | 'effort'>) => `${b.suite}-${b.set}-${b.model}-${b.effort}.json`;

// Totals only: a run's readings of the real set are her answers, and stay in qa/runs/ (git-ignored).
export const baselinesFrom = (f: EvalFile): Baseline[] => {
  if (f.mode !== 'live') throw new Error('A baseline comes from a live run: a replay measured our code on old replies, not the model.');
  if (f.dirty) throw new Error('A baseline comes from a run on a clean tree, so its commit says what was measured.');
  return f.metrics.map((m) => ({
    suite: f.suite, set: f.set, model: m.model, effort: m.effort, sha: f.sha, at: f.at, metrics: m,
    noise: f.noise.find((n) => n.model === m.model && n.effort === m.effort) ?? null,
  }));
};

/**
 * The wider of the parent's gate and the baseline's noise band; a cut-off guess stays absolute (T52, parent 2026-12-11).
 * The band is the spread of single repeats, and a live run is compared as the average of its `repeats`, so the band
 * shrinks by √repeats. A replay is never widened: nothing in it is random, so a change is our code (P3 review #2, parent
 * 2026-12-12).
 */
export const widen = (gates: Gates, noise: Noise | null, run: { mode: string; repeats: number }): Gates => {
  if (run.mode !== 'live' || !noise) return gates;
  const shrink = Math.sqrt(Math.max(1, run.repeats));
  return {
    ...gates,
    accuracyDrop: Math.max(gates.accuracyDrop, (noise.accuracyRange ?? 0) / shrink),
    silentMisreadRise: Math.max(gates.silentMisreadRise, (noise.silentMisreadRange ?? 0) / shrink),
    ...(gates.silentWrongMarkRise === undefined ? {} : { silentWrongMarkRise: Math.max(gates.silentWrongMarkRise, (noise.silentWrongMarkRange ?? 0) / shrink) }),
  };
};

const SAME_READINGS = ['runs', 'failed', 'blanks', 'correct', 'silentMisreads', 'guessedSkipped'] as const;

// Each call of one model × effort as its readings, so two runs compare blank by blank (T57 X3-5, C3-6).
const readingsOf = (runs: readonly CaseRun[], b: Pick<Baseline, 'model' | 'effort'>): Map<string, string> =>
  new Map(runs.filter((r) => byModel(r, b)).map((r) => [`case ${r.case}, repeat ${r.repeat}`,
    JSON.stringify([r.ok, r.items.map((it) => [it.n, it.part, it.student_answer, it.read_confidence])])]));

const firstDifference = (a: Map<string, string>, b: Map<string, string>): string | undefined =>
  [...new Set([...a.keys(), ...b.keys()])].sort().find((k) => a.get(k) !== b.get(k));

/**
 * T52d: a live baseline recorded before marks were measured gains them from a free replay of its own replies. The
 * replay must read exactly as the live run the baseline came from did, call by call and blank by blank (T57 X3-5:
 * equal totals are not the same replies); the live sha, readings and bands stay.
 */
export const withMarks = (b: Baseline, replay: Pick<EvalFile, 'mode' | 'metrics' | 'noise' | 'runs'>, live: Pick<EvalFile, 'mode' | 'sha' | 'runs'>): Baseline => {
  if (replay.mode !== 'replay') throw new Error('Marks are added from a replay of the baseline\'s own replies, not a new live run.');
  if (live.mode !== 'live') throw new Error('Name the live run the baseline came from (--live <eval.json>).');
  if (live.sha !== b.sha) throw new Error(`The baseline came from ${b.sha}, the named live run from ${live.sha}: name the live run it came from.`);
  const m = replay.metrics.find((x) => byModel(x, b));
  if (!m) throw new Error(`The replay has no ${b.model}/${b.effort}.`);
  const differ = SAME_READINGS.filter((k) => m[k] !== b.metrics[k]);
  if (differ.length) throw new Error(`The replay read differently from the baseline (${differ.join(', ')}): it is not a replay of this baseline's replies.`);
  const call = firstDifference(readingsOf(replay.runs, b), readingsOf(live.runs, b));
  if (call) throw new Error(`The replay read differently from the live run at ${call}: it is not a replay of this baseline's replies.`);
  const n = replay.noise.find((x) => byModel(x, b));
  return {
    ...b,
    metrics: { ...b.metrics, marked: m.marked, wrongMarks: m.wrongMarks, silentWrongMarks: m.silentWrongMarks, silentWrongMarkRate: m.silentWrongMarkRate, missedMistakes: m.missedMistakes },
    noise: b.noise && { ...b.noise, silentWrongMarkRange: n?.silentWrongMarkRange ?? null },
  };
};

/** Every baseline gains its marks, or the first refusal throws and none changes (T57 X3-5). */
export const marksForAll = (bs: readonly Baseline[], replay: Pick<EvalFile, 'mode' | 'metrics' | 'noise' | 'runs'>, live: Pick<EvalFile, 'mode' | 'sha' | 'runs'>): Baseline[] =>
  bs.map((b) => withMarks(b, replay, live));

const byModel = (m: Pick<Metrics, 'model' | 'effort'>, b: Pick<Baseline, 'model' | 'effort'>) => b.model === m.model && b.effort === m.effort;

type Run = Pick<EvalFile, 'suite' | 'set' | 'mode' | 'metrics' | 'noise'>;

// T57 X3-3: rates over a cut-down run can pass, so a run must cover as many calls and blanks per repeat as its baseline.
const coverage = (now: Metrics, nowRepeats: number, base: Baseline): string[] => {
  const baseRepeats = base.noise?.repeats ?? 1;
  const per = (x: number, r: number) => x / Math.max(1, r);
  const same = per(now.runs, nowRepeats) === per(base.metrics.runs, baseRepeats) && per(now.blanks, nowRepeats) === per(base.metrics.blanks, baseRepeats);
  return same ? [] : [`${now.model}/${now.effort}: the run covers ${per(now.runs, nowRepeats)} call(s) and ${per(now.blanks, nowRepeats)} blank(s) per repeat, the baseline ${per(base.metrics.runs, baseRepeats)} and ${per(base.metrics.blanks, baseRepeats)}: compare the whole set`];
};

const compareOne = (now: Metrics, own: readonly Baseline[], gates: Gates, f: Run): Comparison => {
  const base = own.find((b) => byModel(now, b));
  const repeats = f.noise.find((n) => byModel(now, n))?.repeats ?? 1;
  const c = compare([now], base ? [base.metrics] : [], widen(gates, base?.noise ?? null, { mode: f.mode, repeats }));
  const short = base ? coverage(now, repeats, base) : [];
  return { ok: c.ok && short.length === 0, failures: [...short, ...c.failures], warnings: c.warnings };
};

const reportOnly = (set: string, c: Comparison): Comparison =>
  ({ ok: true, failures: [], warnings: [...c.failures.map((f) => `report only (${set} set): ${f}`), ...c.warnings] });

export const compareRun = (f: Run, baselines: readonly Baseline[], gates: Gates): Comparison => {
  const own = baselines.filter((b) => b.suite === f.suite && b.set === f.set);
  const parts = f.metrics.map((m) => compareOne(m, own, gates, f));
  const missing = own.filter((b) => !f.metrics.some((m) => byModel(m, b))).map((b) => `${b.model}/${b.effort}: the run has no result for this baseline`);
  const empty = f.metrics.length ? [] : ['the run has no results to compare'];
  const failures = [...empty, ...missing, ...parts.flatMap((c) => c.failures)];
  const all = { ok: failures.length === 0, failures, warnings: parts.flatMap((c) => c.warnings) };
  return gates.reportOnlySets?.includes(f.set) ? reportOnly(f.set, all) : all;
};
