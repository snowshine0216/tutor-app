// The content of a run's corrections.json: the proof of every declared key, from the native rows and each check's own
// recorded execution. verify writes it; grade preparation recomputes it.
import type { TestRow } from '../evidence';
import { expectedNames, prove, type Execution, type Outcome } from './prove';
import type { Extraction, Guard } from './types';

/** `rows` counts corrections, `groups` their keys and `members` the cases those keys expect. */
export type CorrectionsReport = { rows: number; groups: number; members: number; problems: string[]; outcomes: Outcome[] };

const casesOf = (g: Guard) => (g.kind === 'test' ? expectedNames(g).length : 1);

export const correctionsReport = (source: Extraction, tests: readonly TestRow[], checks: readonly Execution[]): CorrectionsReport => {
  const { guards } = source;
  const proof = prove(guards, tests, checks);
  return {
    rows: new Set(guards.map((g) => g.correction)).size, groups: guards.length,
    members: guards.reduce((n, g) => n + casesOf(g), 0),
    problems: [
      ...source.problems.map((p) => `${p.path}:${p.line}: ${p.key ?? 'guard'}: ${p.message}`), ...proof.problems,
      ...proof.outcomes.flatMap((o, i) => o.problems.map((p) => `${o.key} (${guards[i].file}): ${p}`)),
    ],
    outcomes: proof.outcomes,
  };
};
