// C10 baseline provenance. qa/code-limits.txt is a candidate-editable file, so trusting it lets a branch launder its own
// violation by adding an entry or raising a value. An entry is valid only if the reviewed base (merge-base of HEAD and
// origin/main, as task-verdict.ts finds it) measures at least that value for the same path, symbol and kind. The base
// copies of the files the baseline names arrive as synthetic `@base/<path>` files (read from git at the I/O edge, run.ts);
// `@base/.rev` carries the base revision. Without it the baseline cannot be proven and C10 fails closed (UNPROVEN).
// Lowering or removing an entry is always allowed.
import { measureFile, type Measure } from './limits-measure';
import type { Finding, SourceFile } from './types';

export const BASE_PREFIX = '@base/';
export const BASE_REV = `${BASE_PREFIX}.rev`;
export const BASELINE_FILE = 'qa/code-limits.txt';

export const keyOf = (m: Pick<Measure, 'path' | 'symbol' | 'kind'>) => `${m.path} :: ${m.symbol} :: ${m.kind}`;

const at = (message: string): Finding => ({ check: 'C10', path: BASELINE_FILE, line: 1, message });

const baseMeasures = (files: readonly SourceFile[]): Map<string, number> =>
  new Map(files.filter((f) => f.path.startsWith(BASE_PREFIX) && f.path !== BASE_REV)
    .flatMap((f) => measureFile(f.path.slice(BASE_PREFIX.length), f.text).map((m) => [keyOf(m), m.value] as const)));

const judge = (base: Map<string, number>) => ([key, value]: readonly [string, number]): Finding[] => {
  const was = base.get(key);
  if (was === undefined) return [at(`baseline entry "${key}" is not a violation on the reviewed base: a new violation cannot be baselined, split it`)];
  return value > was ? [at(`baseline entry "${key}" is raised to ${value} but the reviewed base measures ${was}: lower it or split the code`)] : [];
};

export const provenanceFindings = (entries: ReadonlyMap<string, number>, files: readonly SourceFile[]): Finding[] => {
  if (!entries.size) return [];
  if (!files.some((f) => f.path === BASE_REV)) return [at('UNPROVEN: no reviewed base (git merge-base HEAD origin/main) is available, so the baseline entries cannot be checked; fetch origin/main')];
  return [...entries].flatMap(judge(baseMeasures(files)));
};
