// Report-only bridge translating Tutor native run artifacts into trust-loop/check-v1 envelopes and verifying them.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatPolicySummary, planChecks, type PolicyPlan } from './check-policy';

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
  report: { sha: string; dirty: boolean; ok: boolean; steps: readonly TutorStepRow[]; journeys?: readonly TutorJourneyRow[] };
  tests: readonly TutorTestRow[];
  corrections?: { rows: number; problems: readonly string[] };
};
export type EvidenceVerdict = { ok: boolean; problems: string[]; completed: CheckClass[]; missing: CheckClass[] };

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

const matchesTestClass = (cls: CheckClass, file: string): boolean => {
  if (cls === 'unit') return true;
  if (cls === 'property') return /(?:property|properties)\.test\.tsx?$/.test(file);
  if (cls === 'fuzz') return /fuzz\.test\.tsx?$/.test(file);
  if (cls === 'model') return /model\.test\.tsx?$/.test(file);
  if (cls === 'replay') return /incident-path\.test\.tsx?$/.test(file);
  if (cls === 'integration') {
    return /(?:^|\/)backend\/src\/(?:routes|store|voice|brain)\//.test(file) &&
      !/model\.test\.|fuzz\.test\.|(?:property|properties)\.test\./.test(file);
  }
  return false;
};

const assertionsForClass = (cls: CheckClass, input: TutorRunInput): CheckAssertion[] => {
  if (cls === 'static') return input.report.steps.filter((s) => s.name === 'checks' || s.name === 'typecheck').map(stepAssertion);
  if (cls === 'mutation') return input.report.steps.filter((s) => s.name === 'mutate').map(stepAssertion);
  if (cls === 'browser') {
    return (input.report.journeys ?? []).map((j) => ({ name: j.title, ok: j.status === 'passed', skipped: j.status === 'skipped' }));
  }
  const rows = input.tests.filter((t) => matchesTestClass(cls, t.file)).map(toAssertion);
  if (cls === 'replay') {
    const offline = input.report.steps.filter((s) => s.name === 'offline').map(stepAssertion);
    return [...rows, ...offline];
  }
  return rows;
};

const makeEnvelope = (input: TutorRunInput, cls: CheckClass): CheckEnvelope | null => {
  const assertions = assertionsForClass(cls, input);
  if (!assertions.length) return null;
  const status = assertions.every((a) => a.ok && !a.skipped) ? 'PASS' : 'FAIL';
  return { schema: 'trust-loop/check-v1', task: input.task, runId: input.runId, commit: input.commit, id: cls, type: cls, status, assertions };
};

export const buildCheckEnvelopes = (
  input: TutorRunInput,
  classes: readonly CheckClass[] = CHECK_CLASSES,
): CheckEnvelope[] => classes.flatMap((cls) => {
  const env = makeEnvelope(input, cls);
  return env ? [env] : [];
});

const assertionProblems = (type: CheckClass, assertions: readonly CheckAssertion[]): string[] => {
  if (!assertions.length) return [`${type}: empty assertions`];
  const seen = new Set<string>();
  const problems: string[] = [];
  for (const a of assertions) {
    if (seen.has(a.name)) problems.push(`${type}: duplicate assertion "${a.name}"`);
    seen.add(a.name);
    if (a.skipped) problems.push(`${type}: skipped assertion "${a.name}"`);
    else if (!a.ok) problems.push(`${type}: failed assertion "${a.name}"`);
  }
  return problems;
};

const envelopeProblems = (env: CheckEnvelope, candidateSha: string): string[] => [
  ...(env.schema !== 'trust-loop/check-v1' ? [`invalid schema ${env.schema}`] : []),
  ...(env.id !== env.type ? [`mismatched envelope id "${env.id}" vs type "${env.type}"`] : []),
  ...(env.commit !== candidateSha ? [`stale envelope ${env.type}: commit ${env.commit} !== ${candidateSha}`] : []),
  ...(env.status !== 'PASS' ? [`${env.type}: status is ${env.status}`] : []),
  ...assertionProblems(env.type, env.assertions),
];

const duplicateTypeProblems = (envelopes: readonly CheckEnvelope[]): string[] => {
  const counts = new Map<string, number>();
  for (const env of envelopes) counts.set(env.type, (counts.get(env.type) ?? 0) + 1);
  return [...counts.entries()].filter(([, n]) => n > 1).map(([t]) => `duplicate envelope for ${t}`);
};

export const validateRunEvidence = (input: {
  candidateSha: string;
  runSha: string;
  dirty: boolean;
  requiredClasses: readonly CheckClass[];
  envelopes: readonly CheckEnvelope[];
  correctionsProblems?: readonly string[];
}): EvidenceVerdict => {
  const byType = new Map<CheckClass, CheckEnvelope>();
  for (const env of input.envelopes) if (env.id === env.type) byType.set(env.type, env);
  const completed = input.requiredClasses.filter((cls) => byType.has(cls));
  const missing = input.requiredClasses.filter((cls) => !byType.has(cls));
  const problems = [
    ...(input.dirty ? ['run executed on a dirty tree'] : []),
    ...(input.runSha !== input.candidateSha ? [`stale run: expected ${input.candidateSha}, got ${input.runSha}`] : []),
    ...duplicateTypeProblems(input.envelopes),
    ...input.envelopes.flatMap((env) => envelopeProblems(env, input.candidateSha)),
    ...missing.map((cls) => `missing required check class: ${cls}`),
    ...(input.correctionsProblems ?? []),
  ];
  return { ok: problems.length === 0, problems, completed, missing };
};

export const formatEvidenceSummary = (plan: PolicyPlan, verdict: EvidenceVerdict): string => [
  formatPolicySummary(plan),
  `evidence (report-only): ${verdict.ok ? 'COMPLETE' : 'INCOMPLETE'}`,
  `completed classes: ${verdict.completed.join(', ') || '(none)'}`,
  `missing classes: ${verdict.missing.join(', ') || '(none)'}`,
  ...verdict.problems.map((p) => `  - ${p}`),
].join('\n');

const loadRunInput = (runDir: string): TutorRunInput => {
  const report = JSON.parse(readFileSync(join(runDir, 'report.json'), 'utf8')) as TutorRunInput['report'];
  const testsPath = join(runDir, 'tests.json');
  const tests = existsSync(testsPath) ? (JSON.parse(readFileSync(testsPath, 'utf8')) as TutorTestRow[]) : [];
  const corrPath = join(runDir, 'corrections.json');
  const corrections = existsSync(corrPath) ? (JSON.parse(readFileSync(corrPath, 'utf8')) as TutorRunInput['corrections']) : undefined;
  return { task: 'local', runId: runDir.split('/').at(-1) ?? 'local', commit: report.sha, report, tests, corrections };
};

const argValue = (args: readonly string[], flag: string): string | undefined => {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
};

const resolveRunDir = (root: string, explicit: string | undefined): string => {
  if (explicit) return resolve(root, explicit);
  const latest = join(root, 'qa', 'runs', 'latest');
  if (!existsSync(latest)) throw new Error('no --run specified and qa/runs/latest does not exist');
  return readFileSync(latest, 'utf8').trim();
};

const runCli = (): void => {
  const args = process.argv.slice(2);
  const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim() || process.cwd();
  const plan = planChecks({ root, base: argValue(args, '--base') ?? 'HEAD', worktree: args.includes('--worktree') });
  const runInput = loadRunInput(resolveRunDir(root, argValue(args, '--run')));
  const candidateSha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const required = plan.requiredClasses.filter((c): c is CheckClass => (CHECK_CLASSES as readonly string[]).includes(c));
  const verdict = validateRunEvidence({
    candidateSha,
    runSha: runInput.report.sha,
    dirty: runInput.report.dirty,
    requiredClasses: required,
    envelopes: buildCheckEnvelopes(runInput, required),
    correctionsProblems: runInput.corrections?.problems,
  });
  console.log(args.includes('--json') ? JSON.stringify({ plan, verdict }, null, 2) : formatEvidenceSummary(plan, verdict));
  process.exit(args.includes('--strict') && (!verdict.ok || plan.gaps.length > 0) ? 1 : 0);
};

const isDirectRun = (): boolean => {
  try { return realpathSync(process.argv[1] ?? '') === fileURLToPath(import.meta.url); } catch { return false; }
};

if (isDirectRun()) runCli();
