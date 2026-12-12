// Pure: compare an eval run's metrics with the committed baseline under the spec's gates (docs/SPEC-qa.md Rule 4).
// The thresholds come in as `gates`; the real ones live in qa/src/evals/gates.ts, which only the parent commits (S4).
import type { Metrics } from './metrics';

export type Gates = {
  /** Largest allowed fall in reading accuracy, as a fraction (0.03 = 3 points; the measured noise band). */
  accuracyDrop: number;
  /** Largest allowed rise in the silent misread rate (0: it must not rise at all). */
  silentMisreadRise: number;
  /** Cut-off questions a run may guess (0: never guess, D15/R6). */
  guessedSkipped: number;
  /** A rise in the confirm rate beyond this only warns (too many "对吗？" annoy a 7-year-old). */
  confirmRateRise: number;
  /** Sets whose comparison only prints: their failures become warnings (T52: the real set is too small to gate). */
  reportOnlySets?: readonly string[];
  /** T52d: largest allowed rise in silent wrong marks (a right answer shown ✗ without asking); unset only warns. */
  silentWrongMarkRise?: number;
  /** T52d (P3 review #8): largest allowed rise in the share of failed calls; unset only warns. */
  failedRise?: number;
};
export type Comparison = { ok: boolean; failures: string[]; warnings: string[] };

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const points = (x: number) => `${(x * 100).toFixed(1)} points`;
const idOf = (m: Metrics) => `${m.model}/${m.effort}`;

// Rates are fractions of counts, so 0.9 − 0.87 is 0.030000000000000027: a gate is only exceeded beyond a hair.
const EPS = 1e-9;
const beyond = (x: number, gate: number) => x > gate + EPS;

const failuresOf = (now: Metrics, base: Metrics, g: Gates): string[] => [
  ...(beyond(now.silentMisreadRate - base.silentMisreadRate, g.silentMisreadRise)
    ? [`${idOf(now)}: silent misreads rose from ${pct(base.silentMisreadRate)} to ${pct(now.silentMisreadRate)} (a wrong reading she is never asked about)`] : []),
  ...(beyond(base.accuracy - now.accuracy, g.accuracyDrop)
    ? [`${idOf(now)}: accuracy fell from ${pct(base.accuracy)} to ${pct(now.accuracy)}, more than ${points(g.accuracyDrop)}`] : []),
  ...(now.guessedSkipped > g.guessedSkipped ? [`${idOf(now)}: guessed ${now.guessedSkipped} cut-off question(s) instead of skipping them`] : []),
];

const warningsOf = (now: Metrics, base: Metrics, g: Gates): string[] =>
  now.confirmRate - base.confirmRate > g.confirmRateRise
    ? [`${idOf(now)}: confirm rate rose from ${pct(base.confirmRate)} to ${pct(now.confirmRate)}`] : [];

type Found = { failures: string[]; warnings: string[] };
const NONE: Found = { failures: [], warnings: [] };

// A gate the parent has not set yet only warns, so a new metric never fails a run before its threshold is agreed.
const optionalGate = (what: string, from: number, to: number, gate: number | undefined, why = ''): Found => {
  if (!beyond(to - from, gate ?? 0)) return NONE;
  const line = `${what} rose from ${pct(from)} to ${pct(to)}${why}`;
  return gate === undefined ? { failures: [], warnings: [`${line} (no gate set yet in gates.ts)`] } : { failures: [line], warnings: [] };
};

const hasMarks = (m: Metrics): m is Metrics & { silentWrongMarkRate: number } => typeof m.silentWrongMarkRate === 'number';

// A run with no marks against a baseline that has them would switch the gate off unseen (T57 C3-1, X3-4).
const noMarks = (now: Metrics, g: Gates): Found => {
  const line = `${idOf(now)}: this run measured no marks, but the baseline has them; the silent wrong mark gate cannot be checked`;
  return g.silentWrongMarkRise === undefined ? { failures: [], warnings: [`${line} (no gate set yet in gates.ts)`] } : { failures: [line], warnings: [] };
};

const marksFound = (now: Metrics, base: Metrics, g: Gates): Found => {
  if (!hasMarks(now)) return hasMarks(base) ? noMarks(now, g) : NONE;
  if (!hasMarks(base)) {
    return { failures: [], warnings: [`${idOf(now)}: the baseline has no marks yet (recorded before T52d); add them with eval:baseline -- --add-marks <replay eval.json> --live <live eval.json>`] };
  }
  return optionalGate(`${idOf(now)}: silent wrong marks`, base.silentWrongMarkRate, now.silentWrongMarkRate, g.silentWrongMarkRise, ' (a right answer shown ✗ without asking)');
};

const failedFound = (now: Metrics, base: Metrics, g: Gates): Found =>
  optionalGate(`${idOf(now)}: failed calls`, base.runs ? base.failed / base.runs : 0, now.runs ? now.failed / now.runs : 0, g.failedRise);

export const compare = (current: readonly Metrics[], baseline: readonly Metrics[], gates: Gates): Comparison => {
  const results = current.map((now) => {
    const base = baseline.find((b) => idOf(b) === idOf(now));
    if (!base) return { failures: [`${idOf(now)}: no baseline to compare with; record one first (T52)`], warnings: [] };
    const extra = [marksFound(now, base, gates), failedFound(now, base, gates)];
    return {
      failures: [...failuresOf(now, base, gates), ...extra.flatMap((f) => f.failures)],
      warnings: [...warningsOf(now, base, gates), ...extra.flatMap((f) => f.warnings)],
    };
  });
  const failures = results.flatMap((r) => r.failures);
  return { ok: failures.length === 0, failures, warnings: results.flatMap((r) => r.warnings) };
};
