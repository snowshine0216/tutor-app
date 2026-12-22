// Pure: the native `npm run verify` report must be a complete, passing run of every VERIFY_STEPS step, whatever classes were selected.
import type { TutorStepRow } from './check-envelope';
import { VERIFY_STEPS } from './steps';

export type NativeRun = {
  ok: boolean; steps: readonly TutorStepRow[]; correctionsPresent: boolean;
  /** Absent when the run holds no readable checks.json. */
  checks: readonly { id: string; status: string }[] | undefined;
  journeys: readonly { title: string; status: string }[]; tests: readonly { file: string; name: string; status: string }[];
};

const stepProblem = (steps: readonly TutorStepRow[], name: string): string[] => {
  const rows = steps.filter((s) => s.name === name);
  if (rows.length === 0) return [`native step "${name}" is missing from the run`];
  if (rows.length > 1) return [`native step "${name}" appears ${rows.length} times`];
  return rows[0]!.status === 'pass' ? [] : [`native step "${name}" is ${rows[0]!.status}`];
};

const KNOWN = VERIFY_STEPS.map((s) => s.name as string);

// Mirrors verify.ts: any failing step, journey or test fails the whole run, so a report cannot hide one behind ok:true.
const contradictionProblems = (native: NativeRun): string[] => [
  ...native.steps.filter((s) => !KNOWN.includes(s.name)).map((s) => `unexpected native step "${s.name}" (${s.status})`),
  ...native.steps.filter((s) => !KNOWN.includes(s.name) && s.status !== 'pass').map((s) => `native step "${s.name}" is ${s.status}`),
  ...native.journeys.filter((j) => j.status !== 'passed').map((j) => `native journey "${j.title}" is ${j.status}`),
  ...native.tests.filter((r) => r.status === 'failed').map((r) => `native test "${r.name}" is failed (${r.file})`),
];

export const nativeProblems = (native: NativeRun): string[] => [
  ...(native.ok ? [] : ['report.ok is false: the native verify run did not pass']),
  ...(native.correctionsPresent ? [] : ['corrections.json is missing from the run']),
  ...(native.checks ? [] : ['checks.json is missing from the run']),
  ...(native.checks ?? []).filter((c) => c.status !== 'passed').map((c) => `native check "${c.id}" is ${c.status}`),
  ...VERIFY_STEPS.flatMap((s) => stepProblem(native.steps, s.name)),
  ...contradictionProblems(native),
];
