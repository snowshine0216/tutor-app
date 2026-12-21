// Report-only bridge verdict: do a verify run's artifacts prove the obligations the trust-loop plan derived? Pure core.
import { formatPolicySummary, type PolicyPlan } from './check-policy';
import { buildCheckEnvelopes, CHECK_CLASSES, type CheckAssertion, type CheckClass, type CheckEnvelope, type TutorRunInput } from './check-envelope';
import { duplicateWarnings, obligationProblems, unevaluatedObligations, type Obligation } from './check-obligations';
import { nativeProblems, type NativeRun } from './check-steps';
import { deepUnproven, witnessMessage } from './check-witness';

export * from './check-envelope';
export type { Obligation } from './check-obligations';
export type EvidenceState = 'COMPLETE' | 'INCOMPLETE' | 'UNPROVEN';
export type EvidenceVerdict = {
  state: EvidenceState; ok: boolean; problems: string[]; unproven: string[]; warnings: string[];
  obligationsChecked: string[]; completed: CheckClass[]; missing: CheckClass[];
};

const assertionProblems = (type: CheckClass, assertions: readonly CheckAssertion[]): string[] => [
  ...(assertions.length ? [] : [`${type}: empty assertions`]),
  ...assertions.filter((a) => a.skipped).map((a) => `${type}: skipped assertion "${a.name}"`),
  ...assertions.filter((a) => !a.skipped && !a.ok).map((a) => `${type}: failed assertion "${a.name}"`),
];

const envelopeProblems = (env: CheckEnvelope, candidateSha: string): string[] => [
  ...(env.schema !== 'trust-loop/check-v1' ? [`invalid schema ${env.schema}`] : []),
  ...(env.id !== env.type ? [`mismatched envelope id "${env.id}" vs type "${env.type}"`] : []),
  ...(env.commit !== candidateSha ? [`stale envelope ${env.type}: commit ${env.commit} !== ${candidateSha}`] : []),
  ...(env.status !== 'PASS' ? [`${env.type}: status is ${env.status}`] : []),
  ...assertionProblems(env.type, env.assertions),
];

const duplicateTypeProblems = (envelopes: readonly CheckEnvelope[]): string[] => {
  const types = envelopes.map((e) => e.type);
  return [...new Set(types.filter((t, i) => types.indexOf(t) !== i))].map((t) => `duplicate envelope for ${t}`);
};

export type EvidenceInput = {
  candidateSha: string; runSha: string; dirty: boolean;
  requiredClasses: readonly CheckClass[]; envelopes: readonly CheckEnvelope[];
  native: NativeRun; receiptProblems: readonly string[];
  correctionsProblems?: readonly string[]; obligations?: readonly Obligation[];
  capabilities?: readonly string[]; gaps?: readonly string[];
  /** Problems from evaluating model.freshness; undefined means it was not evaluated, so it stays UNPROVEN. */
  freshness?: readonly string[];
};

const runProblems = (i: EvidenceInput, missing: readonly CheckClass[]): string[] => [
  ...(i.dirty ? ['run executed on a dirty tree'] : []),
  ...(i.runSha !== i.candidateSha ? [`stale run: expected ${i.candidateSha}, got ${i.runSha}`] : []),
  ...nativeProblems(i.native, i.requiredClasses),
  ...duplicateTypeProblems(i.envelopes),
  ...i.envelopes.flatMap((env) => envelopeProblems(env, i.candidateSha)),
  ...missing.map((cls) => `missing required check class: ${cls}`),
  ...obligationProblems(i.obligations ?? [], i.envelopes),
  ...(i.correctionsProblems ?? []),
  ...(i.freshness ?? []),
];

const unprovenReasons = (i: EvidenceInput, deep: readonly CheckClass[]): string[] => [
  ...i.receiptProblems,
  ...deep.map((cls) => witnessMessage(cls, i.capabilities ?? [])),
  ...unevaluatedObligations(i.obligations ?? [], i.freshness !== undefined),
  ...(i.gaps ?? []),
];

export const validateRunEvidence = (i: EvidenceInput): EvidenceVerdict => {
  const obligations = i.obligations ?? [];
  const present = new Set(i.envelopes.filter((e) => e.id === e.type).map((e) => e.type));
  const deep = deepUnproven(i.requiredClasses, obligations);
  const judged = i.requiredClasses.filter((cls) => !deep.includes(cls));
  const missing = judged.filter((cls) => !present.has(cls));
  const problems = runProblems(i, missing);
  const unproven = unprovenReasons(i, deep);
  const state: EvidenceState = problems.length ? 'INCOMPLETE' : unproven.length ? 'UNPROVEN' : 'COMPLETE';
  return {
    state, ok: state === 'COMPLETE', problems, unproven, warnings: duplicateWarnings(obligations, i.envelopes),
    obligationsChecked: obligations.filter((o) => o.assertions?.length).map((o) => o.id),
    completed: judged.filter((cls) => present.has(cls)), missing,
  };
};

export type PlanView = Pick<PolicyPlan, 'requiredClasses' | 'obligations' | 'changedCapabilities' | 'impactedCapabilities' | 'gaps'>;
export type RunExtras = { receiptProblems: readonly string[]; freshness?: readonly string[] };

export const evidenceInputFor = (run: TutorRunInput, candidateSha: string, plan: PlanView, extras: RunExtras): EvidenceInput => {
  const required = plan.requiredClasses.filter((c): c is CheckClass => (CHECK_CLASSES as readonly string[]).includes(c));
  return {
    candidateSha, runSha: run.report.sha, dirty: run.report.dirty, requiredClasses: required,
    envelopes: buildCheckEnvelopes(run, required, plan.obligations),
    native: { ok: run.report.ok === true, steps: run.report.steps, correctionsPresent: run.corrections !== undefined },
    receiptProblems: extras.receiptProblems, correctionsProblems: run.corrections?.problems,
    obligations: plan.obligations, capabilities: [...plan.changedCapabilities, ...plan.impactedCapabilities],
    gaps: plan.gaps.map((g) => `plan gap [${g.rule}] ${g.id}: ${g.reason}`), freshness: extras.freshness,
  };
};

export const formatEvidenceSummary = (plan: PolicyPlan, v: EvidenceVerdict): string => [
  formatPolicySummary(plan),
  `evidence (report-only): ${v.state}`,
  `completed classes: ${v.completed.join(', ') || '(none)'}`,
  `missing classes: ${v.missing.join(', ') || '(none)'}`,
  `named obligations checked: ${v.obligationsChecked.join(', ') || '(none)'}`,
  ...(v.problems.length ? [`problems (${v.problems.length}):`, ...v.problems.map((p) => `  - ${p}`)] : []),
  ...(v.unproven.length ? [`unproven (${v.unproven.length}):`, ...v.unproven.map((p) => `  - ${p}`)] : []),
  ...(v.warnings.length ? [`warnings (${v.warnings.length}, do not affect the verdict):`, ...v.warnings.map((w) => `  - ${w}`)] : []),
].join('\n');
