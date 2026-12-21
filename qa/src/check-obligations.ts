// Pure: named-assertion obligations from the trust-loop plan, checked against check-v1 envelopes (report-only).
import type { CheckAssertion, CheckEnvelope } from './check-evidence';

export type Obligation = {
  id: string; rule: string; class?: string; capability?: string; assertions?: readonly string[];
};

const rowsFor = (envelopes: readonly CheckEnvelope[], cls: string | undefined, name: string): CheckAssertion[] =>
  envelopes.filter((e) => e.type === cls).flatMap((e) => e.assertions.filter((a) => a.name === name));

const rowProblem = (rows: readonly CheckAssertion[]): string | null => {
  if (rows.length === 0) return 'missing';
  if (rows.length > 1) return `ambiguous duplicate (${rows.length} rows)`;
  if (rows[0]!.skipped) return 'skipped';
  return rows[0]!.ok ? null : 'failed';
};

const assertionProblem = (ob: Obligation, envelopes: readonly CheckEnvelope[], name: string): string[] => {
  const problem = rowProblem(rowsFor(envelopes, ob.class, name));
  return problem ? [`obligation ${ob.id}: ${problem} assertion "${name}" in ${ob.class ?? 'unclassified'}`] : [];
};

export const obligationProblems = (
  obligations: readonly Obligation[],
  envelopes: readonly CheckEnvelope[],
): string[] => obligations.flatMap((ob) => (ob.assertions ?? []).flatMap((name) => assertionProblem(ob, envelopes, name)));

const citedKeys = (obligations: readonly Obligation[]): Set<string> =>
  new Set(obligations.flatMap((ob) => (ob.assertions ?? []).map((name) => `${ob.class}\u0000${name}`)));

const countNames = (env: CheckEnvelope): Map<string, number> =>
  env.assertions.reduce((acc, a) => acc.set(a.name, (acc.get(a.name) ?? 0) + 1), new Map<string, number>());

export const duplicateWarnings = (
  obligations: readonly Obligation[],
  envelopes: readonly CheckEnvelope[],
): string[] => {
  const cited = citedKeys(obligations);
  return envelopes.flatMap((env) =>
    [...countNames(env)]
      .filter(([name, n]) => n > 1 && !cited.has(`${env.type}\u0000${name}`))
      .map(([name, n]) => `${env.type}: duplicate assertion "${name}" (${n} rows, not cited by an obligation)`));
};

export const FRESHNESS_RULE = 'model.freshness';

// Every obligation must be class-level, assertion-bearing or evaluated; anything else is UNPROVEN, never dropped.
export const unevaluatedObligations = (obligations: readonly Obligation[], freshnessEvaluated: boolean): string[] =>
  obligations
    .filter((o) => o.rule !== 'check.classes' && !o.assertions?.length && !(o.rule === FRESHNESS_RULE && freshnessEvaluated))
    .map((o) => `obligation ${o.id} (${o.rule}): no evaluator in the Tutor bridge`);
