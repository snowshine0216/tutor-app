import { z } from 'zod';
import { caseGaps } from '../proof-coverage';
import { LEVELS } from './level';
import { ALL_LOCAL_MUTATION_SETS } from './mutations';
import type { VerificationInput } from './plan';
import { planVerification } from './selection';

const text = z.string().min(1);
const reportShape = z.object({
  level: z.enum(LEVELS), full: z.boolean().optional(), base: text.optional(), sha: text, dirty: z.literal(false), ok: z.boolean(),
  failed: z.array(z.never()), skipped: z.array(text),
  steps: z.array(z.object({ name: text, command: text, status: z.enum(['pass', 'skip']) })),
  journeys: z.array(z.object({ title: text, durationMs: z.number().default(0), status: z.literal('passed'),
    steps: z.array(z.object({ name: text, path: text })),
    flaky: z.boolean().optional(), firstError: z.string().optional() })),
});

export type VerificationProof = { input: VerificationInput; readArtifact: (path: string) => Buffer | undefined };

const expectedOf = (input: VerificationInput, value: z.output<typeof reportShape>) => {
  const forceFull = !!value.full || (value.level === 'Large' && input.blast.level !== 'Large');
  const blast = forceFull ? { ...input.blast, level: 'Large' as const, full: true } : input.blast;
  const mutations = forceFull ? [...ALL_LOCAL_MUTATION_SETS] : input.mutations;
  return planVerification(blast, input.recipes, mutations);
};

const stepProblems = (value: z.output<typeof reportShape>, plan: ReturnType<typeof expectedOf>, hosted: boolean): string[] => {
  const deferred = hosted && plan.steps.some(s => s.name === 'mutate' && !s.omitted);
  const skip = (step: typeof plan.steps[number]) => !!step.omitted || (deferred && step.name === 'mutate');
  const skipped = plan.steps.filter(skip).map(s => s.name);
  const omissionsMatch = skipped.length === value.skipped.length && skipped.every((name, i) => name === value.skipped[i]);
  const problems = plan.steps.flatMap((want, i) => {
    const got = value.steps[i];
    return got?.name === want.name && got.command === want.command && got.status === (skip(want) ? 'skip' : 'pass')
      ? [] : [`verification step "${want.name}" does not match its required command, order or result`];
  });
  return [
    ...problems,
    ...(plan.steps.length === value.steps.length ? [] : ['unexpected verification step count']),
    ...(omissionsMatch && value.ok === !deferred ? [] : ['report has incorrect skipped steps or verdict']),
  ];
};

const rawFailures = z.object({
  failed: z.array(z.unknown()).catch([]),
  steps: z.array(z.unknown()).catch([]),
  journeys: z.array(z.unknown()).catch([]),
});
const failedStep = z.object({ name: text, status: z.literal('fail') });
const failedJourney = z.object({ title: text, status: text.refine((s) => s !== 'passed') });
type RawFailures = z.output<typeof rawFailures>;
export type FailedJourney = z.output<typeof failedJourney>;
export type ReportFailures = { steps: string[]; journeys: FailedJourney[] };

const pick = <T>(schema: z.ZodType<T>, items: readonly unknown[]): T[] =>
  items.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });

const extractFailures = (raw: RawFailures): ReportFailures => ({
  steps: [...new Set([...pick(failedStep, raw.steps).map((s) => s.name), ...pick(text, raw.failed)])],
  journeys: [...new Map(
    pick(failedJourney, raw.journeys).map((j) => [JSON.stringify([j.title, j.status]), j]),
  ).values()],
});

export const reportFailures = (report: unknown): ReportFailures => {
  const parsed = rawFailures.safeParse(report);
  return parsed.success ? extractFailures(parsed.data) : { steps: [], journeys: [] };
};

export const failedStepProblem = (name: string): string => `failed step "${name}"`;
export const failedJourneyProblem = (j: FailedJourney): string => `failed journey "${j.title}" (${j.status})`;

const isFailureIssue = (raw: RawFailures, [section, index, field]: readonly PropertyKey[]): boolean => {
  if (typeof index !== 'number') return false;
  if (section === 'failed') return text.safeParse(raw.failed[index]).success;
  if (field !== 'status') return false;
  return section === 'steps'
    ? failedStep.safeParse(raw.steps[index]).success
    : section === 'journeys' && failedJourney.safeParse(raw.journeys[index]).success;
};

const describeIssues = (report: unknown, issues: readonly z.ZodIssue[]): string[] => {
  const parsed = rawFailures.safeParse(report);
  if (!parsed.success) return ['report.json is missing or not an object'];
  const failures = extractFailures(parsed.data);
  const rest = issues
    .filter((issue) => !isFailureIssue(parsed.data, issue.path))
    .map((issue) => `missing or invalid ${issue.path.join('.')}: ${issue.message}`);
  return [...failures.steps.map(failedStepProblem), ...failures.journeys.map(failedJourneyProblem), ...rest];
};

export const selectedReportProblems = (report: unknown, proof: VerificationProof, hosted = false): string[] => {
  const parsed = reportShape.safeParse(report);
  if (!parsed.success) return describeIssues(report, parsed.error.issues);
  const value = parsed.data;
  const { base, candidate, level } = proof.input.blast;
  if (value.sha !== candidate || value.base !== base) return ['report commit or comparison base does not match'];
  if (value.level !== level && value.level !== 'Large') return [`report level ${value.level} does not meet ${level}`];
  const plan = expectedOf(proof.input, value);
  return [...stepProblems(value, plan, hosted), ...caseGaps([...plan.recipes], value.journeys, proof.readArtifact)];
};
