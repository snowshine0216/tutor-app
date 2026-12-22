// Pure judging of the targeted mutations (qa/reading-mutants.mjs). A compiler crash or a missing test is never a kill.
// A mutation that names a guard key is killed only by a failure of the test carrying that key (spec section 3).
import type { TestRow } from '../evidence';

export type Mutation = { file: string; test: string; from: string; to: string; key?: string };
export type Run = { status: number | null; error?: string; rows: readonly TestRow[]; detail?: string };

const fault = (m: Mutation, message: string) => Error(`${m.key ? `${m.key} in ` : ''}${m.file}.ts: ${message}`);

export const mutate = (m: Mutation, source: string): string => {
  if (source.split(m.from).length !== 2) throw fault(m, `Update stale mutation for ${m.from}`);
  return source.replace(m.from, () => m.to);
};

const complete = (m: Mutation, run: Run): void => {
  if (run.error || (run.status !== 0 && run.status !== 1)) throw fault(m, `the suite ${m.test} crashed: ${run.error || `exit ${run.status}`}`);
  if (!run.rows.length || run.rows.some((t) => !['passed', 'failed'].includes(t.status))) throw fault(m, `Incomplete suite ${m.test} ${run.detail ?? ''}`.trim());
};

export const judgeControl = (m: Mutation, run: Run): void => {
  complete(m, run);
  if (run.status !== 0 || run.rows.some((t) => t.status === 'failed')) throw fault(m, `Baseline failed for ${m.test}`);
};

const carrying = (m: Mutation, rows: readonly TestRow[]) => rows.filter((t) => !m.key || t.guards?.includes(m.key));

export const judgeCarrier = (m: Mutation, control: Run): void => {
  if (!carrying(m, control.rows).length) throw fault(m, `no test carries this key in ${m.test}`);
};

export const judgeMutant = (m: Mutation, control: Run, mutant: Run): string => {
  complete(m, mutant);
  const ran = new Set(carrying(m, mutant.rows).map((t) => t.name));
  const absent = m.key ? carrying(m, control.rows).find((t) => !ran.has(t.name)) : undefined;
  if (absent) throw fault(m, `the guarded test did not run: ${absent.name}`);
  const killed = carrying(m, mutant.rows).filter((t) => t.status === 'failed');
  if (!killed.length) throw fault(m, `Survived removing ${m.from}`);
  return killed[0].name;
};
