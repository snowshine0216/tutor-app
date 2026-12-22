// Report-only bridge verdict: do a verify run's artifacts prove the obligations the trust-loop plan derived? Pure core.
import { formatPolicySummary, type PolicyPlan } from './check-policy';
import { buildCheckEnvelopes, CHECK_CLASSES, type CheckAssertion, type CheckClass, type CheckEnvelope, type TutorRunInput } from './check-envelope';
import { duplicateWarnings, obligationProblems, unevaluatedObligations, type Obligation } from './check-obligations';
import { nativeProblems, type NativeRun } from './check-steps';
import { countGaps, deepGaps, FILE_BINDING_LIMITATION, isDeep, witnessFileProblems, witnessNames, type Demand, type WitnessIssue } from './check-witness';

export * from './check-envelope';
export type { Obligation } from './check-obligations';
export type EvidenceState = 'COMPLETE' | 'INCOMPLETE' | 'UNPROVEN';
export type EvidenceVerdict = {
  state: EvidenceState; ok: boolean; problems: string[]; unproven: string[]; warnings: string[];
  obligationsChecked: string[]; missing: CheckClass[]; limitations: string[];
  /** Required classes with an envelope; completed passed every check and the run is bound; failed did not; unprovenClasses lack a witness. */
  launched: CheckClass[]; completed: CheckClass[]; failed: CheckClass[]; unprovenClasses: CheckClass[];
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
  native: NativeRun; receiptProblems: readonly string[]; uncommitted: readonly string[]; demands: readonly Demand[];
  structureProblems?: readonly string[]; correctionsProblems?: readonly string[]; obligations?: readonly Obligation[]; witnessIssues?: readonly WitnessIssue[];
  gaps?: readonly string[];
  /** Problems from evaluating model.freshness; undefined means it was not evaluated, so it stays UNPROVEN. */
  freshness?: readonly string[];
};

const runBlockers = (i: EvidenceInput): string[] => [
  ...(i.dirty ? ['run executed on a dirty tree'] : []),
  ...(i.runSha !== i.candidateSha ? [`stale run: expected ${i.candidateSha}, got ${i.runSha}`] : []),
  ...nativeProblems(i.native),
];

const runProblems = (i: EvidenceInput, missing: readonly CheckClass[]): string[] => [
  ...runBlockers(i),
  ...(i.structureProblems ?? []),
  ...duplicateTypeProblems(i.envelopes),
  ...i.envelopes.flatMap((env) => envelopeProblems(env, i.candidateSha)),
  ...missing.map((cls) => `missing required check class: ${cls}`),
  ...obligationProblems(i.obligations ?? [], i.envelopes),
  ...(i.witnessIssues ?? []).map((w) => w.message),
  ...(i.correctionsProblems ?? []),
  ...(i.freshness ?? []),
];

const uncommittedReason = (i: EvidenceInput): string[] => (i.uncommitted.length
  ? [`working tree has ${i.uncommitted.length} uncommitted change(s) the run never tested (${i.uncommitted.slice(0, 5).join('; ').trim()}); it ran commit ${i.runSha.slice(0, 7)}`]
  : []);

const unprovenReasons = (i: EvidenceInput, deep: readonly string[]): string[] => [
  ...i.receiptProblems, ...uncommittedReason(i), ...deep,
  ...unevaluatedObligations(i.obligations ?? [], i.freshness !== undefined),
  ...(i.gaps ?? []),
];

const classProblems = (i: EvidenceInput, cls: CheckClass): string[] => [
  ...i.envelopes.filter((e) => e.type === cls).flatMap((e) => envelopeProblems(e, i.candidateSha)),
  ...obligationProblems((i.obligations ?? []).filter((o) => o.class === cls), i.envelopes),
];

const hasWitnesses = (i: EvidenceInput): boolean =>
  i.requiredClasses.some((cls) => isDeep(cls) && witnessNames(i.obligations ?? [], cls).length > 0);

const isBlocked = (i: EvidenceInput): boolean =>
  runBlockers(i).length > 0 || i.receiptProblems.length > 0 || i.uncommitted.length > 0 || (i.structureProblems?.length ?? 0) > 0;

type Lists = { missing: CheckClass[]; launched: CheckClass[]; failed: CheckClass[]; completed: CheckClass[]; unprovenClasses: CheckClass[]; reasons: string[] };

const classLists = (i: EvidenceInput): Lists => {
  const present = new Set(i.envelopes.filter((e) => e.id === e.type).map((e) => e.type));
  const gaps = deepGaps(i.requiredClasses, i.demands, i.obligations ?? []);
  const counts = countGaps(i.requiredClasses, gaps.classes);
  const judged = i.requiredClasses.filter((cls) => !gaps.classes.includes(cls));
  const launched = judged.filter((cls) => present.has(cls));
  const failed = launched.filter((cls) => classProblems(i, cls).length > 0);
  const unprovenClasses = [...new Set([...gaps.classes, ...counts.classes, ...(i.witnessIssues ?? []).map((w) => w.cls)])];
  return {
    missing: judged.filter((cls) => !present.has(cls)), launched, failed, unprovenClasses,
    completed: isBlocked(i) ? [] : launched.filter((cls) => !failed.includes(cls) && !unprovenClasses.includes(cls)),
    reasons: [...gaps.messages, ...counts.messages],
  };
};

export const validateRunEvidence = (i: EvidenceInput): EvidenceVerdict => {
  const obligations = i.obligations ?? [];
  const { reasons, ...lists } = classLists(i);
  const problems = runProblems(i, lists.missing);
  const unproven = unprovenReasons(i, reasons);
  const state: EvidenceState = problems.length ? 'INCOMPLETE' : unproven.length ? 'UNPROVEN' : 'COMPLETE';
  return {
    state, ok: state === 'COMPLETE', problems, unproven, warnings: duplicateWarnings(obligations, i.envelopes),
    obligationsChecked: obligations.filter((o) => o.assertions?.length).map((o) => o.id),
    limitations: hasWitnesses(i) ? [FILE_BINDING_LIMITATION] : [], ...lists,
  };
};

export type PlanView = Pick<PolicyPlan, 'requiredClasses' | 'obligations' | 'changedCapabilities' | 'impactedCapabilities' | 'gaps'>;
export type RunExtras = { receiptProblems: readonly string[]; structureProblems?: readonly string[]; uncommitted: readonly string[]; freshness?: readonly string[] };

export const evidenceInputFor = (
  run: TutorRunInput, candidateSha: string, plan: PlanView, extras: RunExtras, demands: readonly Demand[],
): EvidenceInput => {
  const required = plan.requiredClasses.filter((c): c is CheckClass => (CHECK_CLASSES as readonly string[]).includes(c));
  return {
    candidateSha, runSha: run.report.sha, dirty: run.report.dirty, requiredClasses: required,
    envelopes: buildCheckEnvelopes(run, required, plan.obligations),
    native: { ok: run.report.ok === true, steps: run.report.steps, correctionsPresent: run.corrections !== undefined, checks: run.checks, journeys: run.report.journeys ?? [], tests: run.tests },
    receiptProblems: extras.receiptProblems, structureProblems: extras.structureProblems, uncommitted: extras.uncommitted, correctionsProblems: run.corrections?.problems,
    obligations: plan.obligations, demands, witnessIssues: witnessFileProblems(run.tests, demands, plan.obligations),
    gaps: plan.gaps.map((g) => `plan gap [${g.rule}] ${g.id}: ${g.reason}`), freshness: extras.freshness,
  };
};

export const formatEvidenceSummary = (plan: PolicyPlan, v: EvidenceVerdict): string => [
  formatPolicySummary(plan),
  `evidence (report-only): ${v.state}`,
  `launched classes: ${v.launched.join(', ') || '(none)'}`,
  `completed classes: ${v.completed.join(', ') || '(none)'}`,
  `failed classes: ${v.failed.join(', ') || '(none)'}`,
  `unproven classes: ${v.unprovenClasses.join(', ') || '(none)'}`,
  `missing classes: ${v.missing.join(', ') || '(none)'}`,
  `named obligations checked: ${v.obligationsChecked.join(', ') || '(none)'}`,
  ...(v.problems.length ? [`problems (${v.problems.length}):`, ...v.problems.map((p) => `  - ${p}`)] : []),
  ...(v.unproven.length ? [`unproven (${v.unproven.length}):`, ...v.unproven.map((p) => `  - ${p}`)] : []),
  ...v.limitations.map((l) => `limitation (unproven): ${l}`),
  ...(v.warnings.length ? [`warnings (${v.warnings.length}, do not affect the verdict):`, ...v.warnings.map((w) => `  - ${w}`)] : []),
].join('\n');
