// C10 caps candidate-editable entries at the reviewed base measurement for the same path, symbol and kind.
// Only violations have measures. A missing key therefore leaves the ordinary hard limit in force.
import { measureFile, type Measure } from './limits-measure';
import type { BaseSnapshot, Finding } from './types';

export const BASE_PREFIX = '@base/';
export const BASELINE_FILE = 'qa/code-limits.txt';

export const keyOf = (m: Pick<Measure, 'path' | 'symbol' | 'kind'>) => `${m.path} :: ${m.symbol} :: ${m.kind}`;

const at = (message: string): Finding => ({ integrity: true, check: 'C10', path: BASELINE_FILE, line: 1, message });

const baseMeasures = (snapshot?: BaseSnapshot): Map<string, number> =>
  new Map([...snapshot?.files ?? []]
    .flatMap(([path, text]) => measureFile(path, text).map((m) => [keyOf(m), m.value] as const)));

export const reviewedBaseline = (entries: ReadonlyMap<string, number>, snapshot?: BaseSnapshot) => {
  if (entries.size && !snapshot?.rev) {
    return { allowed: entries, findings: [at('UNPROVEN: no reviewed base (git merge-base HEAD origin/main) is available, so the baseline entries cannot be checked; fetch origin/main')] };
  }
  const base = baseMeasures(snapshot);
  const allowed = new Map([...entries].flatMap(([key, value]) => {
    const was = base.get(key);
    return was === undefined ? [] : [[key, Math.min(value, was)] as const];
  }));
  return { allowed, findings: [] };
};
