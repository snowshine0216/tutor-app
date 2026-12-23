// Prove (spec section 3): each key has exactly its declared cases in the native results, and a check key has that
// check's own recorded execution.
import type { TestRow } from '../evidence';
import type { Guard } from './types';

/** One recorded run of one static check. */
export type Execution = { id: string; status: string };
export type Outcome = { key: string; correction: string; status: 'passed' | 'failed'; problems: string[] };
export type Proof = { outcomes: Outcome[]; problems: string[] };

/** The exact full names the run must report: the declared cases, or the describe path and title of a plain test. */
export const expectedNames = (g: Guard): readonly string[] => g.cases ?? [[...g.describe, g.title].join(' ')];

const caseProblems = (name: string, hits: readonly TestRow[]): string[] => {
  if (hits.length !== 1) return [`${hits.length ? 'duplicate' : 'missing'} case "${name}"`];
  return hits[0].status === 'passed' ? [] : [`${hits[0].status} case "${name}"`];
};

const testProblems = (g: Guard, rows: readonly TestRow[]): string[] => {
  const carrying = rows.filter((r) => r.guards?.includes(g.key));
  const names = expectedNames(g);
  const declared = (r: TestRow) => r.file === g.file && names.includes(r.name);
  return [
    ...names.flatMap((name) => caseProblems(name, carrying.filter((r) => r.file === g.file && r.name === name))),
    ...carrying.filter((r) => !declared(r)).map((r) => `extra case "${r.name}" in ${r.file}`),
  ];
};

const checkProblems = (g: Guard, checks: readonly Execution[]): string[] => {
  const runs = checks.filter((c) => c.id === g.title);
  if (!runs.length) return [`check ${g.title} has no recorded execution`];
  if (runs.length > 1) return [`check ${g.title} has ${runs.length} recorded executions`];
  return runs[0].status === 'passed' ? [] : [`check ${g.title} ${runs[0].status}`];
};

const outcome = (g: Guard, rows: readonly TestRow[], checks: readonly Execution[]): Outcome => {
  const problems = g.kind === 'test' ? testProblems(g, rows)
    : g.kind === 'check' ? checkProblems(g, checks) : ['journey guards are not proven yet (spec D5, Order 3a)'];
  return { key: g.key, correction: g.correction, status: problems.length ? 'failed' : 'passed', problems };
};

const undeclared = (guards: readonly Guard[], rows: readonly TestRow[]): string[] => {
  const known = new Set(guards.map((g) => g.key));
  return [...new Set(rows.flatMap((r) => (r.guards ?? []).filter((k) => !known.has(k))
    .map((k) => `${k}: the run reports this key in ${r.file} but no source declares it`)))];
};

export const prove = (guards: readonly Guard[], rows: readonly TestRow[], checks: readonly Execution[]): Proof => ({
  outcomes: guards.map((g) => outcome(g, rows, checks)),
  problems: [...(guards.length ? [] : ['no guards declared']), ...undeclared(guards, rows)],
});
