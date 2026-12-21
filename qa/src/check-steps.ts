// Pure: does the native `npm run verify` report contain every step the required classes rest on, once, passing?
import type { CheckClass, TutorStepRow } from './check-evidence';

export type NativeRun = { ok: boolean; steps: readonly TutorStepRow[]; correctionsPresent: boolean };

const TEST_CLASSES: readonly CheckClass[] = ['unit', 'integration', 'property', 'fuzz', 'model', 'replay'];

const stepsFor = (cls: CheckClass): string[] => [
  ...(cls === 'static' ? ['checks', 'typecheck'] : []),
  ...(TEST_CLASSES.includes(cls) ? ['test'] : []),
  ...(cls === 'replay' ? ['offline'] : []),
  ...(cls === 'mutation' ? ['mutate'] : []),
  ...(cls === 'browser' ? ['e2e'] : []),
];

export const requiredSteps = (classes: readonly CheckClass[]): string[] => [...new Set(classes.flatMap(stepsFor))];

const stepProblem = (steps: readonly TutorStepRow[], name: string): string[] => {
  const rows = steps.filter((s) => s.name === name);
  if (rows.length === 0) return [`native step "${name}" is missing from the run`];
  if (rows.length > 1) return [`native step "${name}" appears ${rows.length} times`];
  return rows[0]!.status === 'pass' ? [] : [`native step "${name}" is ${rows[0]!.status}`];
};

export const nativeProblems = (native: NativeRun, required: readonly CheckClass[]): string[] => [
  ...(native.ok ? [] : ['report.ok is false: the native verify run did not pass']),
  ...(native.correctionsPresent ? [] : ['corrections.json is missing from the run']),
  ...requiredSteps(required).flatMap((name) => stepProblem(native.steps, name)),
];
