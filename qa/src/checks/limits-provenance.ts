// C10 caps candidate-editable entries at the reviewed base measurement for the same path, symbol and kind.
// Only violations have measures. A missing key therefore leaves the ordinary hard limit in force.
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

export const reviewedBaseline = (entries: ReadonlyMap<string, number>, files: readonly SourceFile[]) => {
  if (entries.size && !files.some((f) => f.path === BASE_REV)) {
    return { allowed: entries, findings: [at('UNPROVEN: no reviewed base (git merge-base HEAD origin/main) is available, so the baseline entries cannot be checked; fetch origin/main')] };
  }
  const base = baseMeasures(files);
  const allowed = new Map([...entries].flatMap(([key, value]) => {
    const was = base.get(key);
    return was === undefined ? [] : [[key, Math.min(value, was)] as const];
  }));
  return { allowed, findings: [] };
};
