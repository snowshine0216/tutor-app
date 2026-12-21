// Pure: the native `npm run verify` report must be a complete, passing run of every VERIFY_STEPS step, whatever classes were selected.
import type { TutorStepRow } from './check-envelope';
import { VERIFY_STEPS } from './steps';

export type NativeRun = { ok: boolean; steps: readonly TutorStepRow[]; correctionsPresent: boolean };

const stepProblem = (steps: readonly TutorStepRow[], name: string): string[] => {
  const rows = steps.filter((s) => s.name === name);
  if (rows.length === 0) return [`native step "${name}" is missing from the run`];
  if (rows.length > 1) return [`native step "${name}" appears ${rows.length} times`];
  return rows[0]!.status === 'pass' ? [] : [`native step "${name}" is ${rows[0]!.status}`];
};

export const nativeProblems = (native: NativeRun): string[] => [
  ...(native.ok ? [] : ['report.ok is false: the native verify run did not pass']),
  ...(native.correctionsPresent ? [] : ['corrections.json is missing from the run']),
  ...VERIFY_STEPS.flatMap((s) => stepProblem(native.steps, s.name)),
];
