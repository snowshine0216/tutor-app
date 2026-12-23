// Pure: translate Tutor native run rows into trust-loop/check-v1 envelopes. Deep classes carry only the plan's cited witnesses.
import type { Obligation } from './check-obligations';
import { isDeep, witnessNames } from './check-witness';

export const CHECK_CLASSES = [
  'unit', 'static', 'integration', 'browser', 'property', 'fuzz', 'model', 'mutation', 'replay',
] as const;
export type CheckClass = typeof CHECK_CLASSES[number];

export type CheckAssertion = { name: string; ok: boolean; skipped: boolean };
export type CheckEnvelope = {
  schema: 'trust-loop/check-v1'; task: string; runId: string; commit: string;
  id: CheckClass; type: CheckClass; status: 'PASS' | 'FAIL'; assertions: CheckAssertion[];
};
export type TutorStepRow = { name: string; status: string };
export type TutorJourneyRow = { title: string; status: string; steps?: readonly { name: string; path: string }[] };
export type TutorTestRow = { file: string; name: string; status: string };
export type TutorRunInput = {
  task: string; runId: string; commit: string;
  report: { sha: string; dirty: boolean; ok: boolean; startedAt?: string; steps: readonly TutorStepRow[]; journeys?: readonly TutorJourneyRow[] };
  tests: readonly TutorTestRow[];
  corrections?: { rows: number; problems: readonly string[] };
  /** Each static check's own recorded run (checks.json). */
  checks?: readonly { id: string; status: string }[];
};

const toAssertion = (row: TutorTestRow): CheckAssertion => ({
  name: row.name,
  ok: row.status === 'passed',
  skipped: row.status === 'skipped' || row.status === 'pending' || row.status === 'todo',
});

const stepAssertion = (step: TutorStepRow): CheckAssertion => ({
  name: step.name,
  ok: step.status === 'pass',
  skipped: step.status === 'skip',
});

const stepsNamed = (input: TutorRunInput, ...names: string[]): CheckAssertion[] =>
  input.report.steps.filter((s) => names.includes(s.name)).map(stepAssertion);

const deepRows = (cls: CheckClass, input: TutorRunInput, obligations: readonly Obligation[]): CheckAssertion[] => {
  const cited = new Set(witnessNames(obligations, cls));
  // Named witnesses are test rows only: a native step (such as `offline`) never satisfies a name, whatever it is called.
  return input.tests.filter((t) => cited.has(t.name)).map(toAssertion);
};

const assertionsForClass = (cls: CheckClass, input: TutorRunInput, obligations: readonly Obligation[]): CheckAssertion[] => {
  if (cls === 'static') return stepsNamed(input, 'checks', 'typecheck');
  if (cls === 'mutation') return stepsNamed(input, 'mutate');
  if (cls === 'browser') {
    return (input.report.journeys ?? []).map((j) => ({ name: j.title, ok: j.status === 'passed', skipped: j.status === 'skipped' }));
  }
  return isDeep(cls) ? deepRows(cls, input, obligations) : input.tests.map(toAssertion);
};

const makeEnvelope = (input: TutorRunInput, cls: CheckClass, obligations: readonly Obligation[]): CheckEnvelope | null => {
  const assertions = assertionsForClass(cls, input, obligations);
  if (!assertions.length) return null;
  const status = assertions.every((a) => a.ok && !a.skipped) ? 'PASS' : 'FAIL';
  return { schema: 'trust-loop/check-v1', task: input.task, runId: input.runId, commit: input.commit, id: cls, type: cls, status, assertions };
};

export const buildCheckEnvelopes = (
  input: TutorRunInput,
  classes: readonly CheckClass[] = CHECK_CLASSES,
  obligations: readonly Obligation[] = [],
): CheckEnvelope[] => classes.flatMap((cls) => {
  const env = makeEnvelope(input, cls, obligations);
  return env ? [env] : [];
});
