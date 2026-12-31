import { z } from 'zod';
import { caseGaps } from '../proof-coverage';
import { LEVELS } from './level';
import { selectedMutations } from './mutations';
import type { VerificationInput } from './plan';
import { planVerification } from './selection';

const text = z.string().min(1);
const reportShape = z.object({
  level: z.enum(LEVELS), base: text.optional(), sha: text, dirty: z.literal(false), ok: z.boolean(),
  failed: z.array(z.never()), skipped: z.array(text),
  steps: z.array(z.object({ name: text, command: text, status: z.enum(['pass', 'skip']) })),
  journeys: z.array(z.object({ title: text, durationMs: z.number().default(0), status: z.literal('passed'),
    steps: z.array(z.object({ name: text, path: text })),
    flaky: z.boolean().optional(), firstError: z.string().optional() })),
});

export type VerificationProof = { input: VerificationInput; readArtifact: (path: string) => Buffer | undefined };

const expectedOf = (input: VerificationInput, level: z.output<typeof reportShape>['level']) => {
  const forceFull = level === 'Large' && input.blast.level !== 'Large';
  const blast = forceFull ? { ...input.blast, level: 'Large' as const } : input.blast;
  const mutations = forceFull ? selectedMutations('Large', []) : input.mutations;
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

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const failureEntries = (report: Record<string, unknown>): string[] => {
  const steps = Array.isArray(report.steps) ? report.steps.filter(isRecord) : [];
  const failedFromSteps = steps.filter((s) => s.status === 'fail' && typeof s.name === 'string').map((s) => String(s.name));
  const failedFromList = Array.isArray(report.failed) ? report.failed.filter((n): n is string => typeof n === 'string' && n.length > 0) : [];
  const stepMsgs = [...new Set([...failedFromSteps, ...failedFromList])].map((name) => `failed step "${name}"`);
  const journeys = Array.isArray(report.journeys) ? report.journeys.filter(isRecord) : [];
  const journeyMsgs = journeys
    .filter((j) => typeof j.status === 'string' && j.status !== 'passed' && typeof j.title === 'string')
    .map((j) => `failed journey "${String(j.title)}" (${String(j.status)})`);
  return [...stepMsgs, ...journeyMsgs];
};

const describeIssues = (report: unknown, issues: readonly z.ZodIssue[]): string[] => {
  if (!isRecord(report)) return ['report.json is missing or not an object'];
  const explicit = failureEntries(report);
  if (explicit.length) return explicit;
  return issues.map((issue) => {
    const field = issue.path.length ? issue.path.join('.') : 'report';
    return `missing or invalid ${field}: ${issue.message}`;
  });
};

export const selectedReportProblems = (report: unknown, proof: VerificationProof, hosted = false): string[] => {
  const parsed = reportShape.safeParse(report);
  if (!parsed.success) return describeIssues(report, parsed.error.issues);
  const value = parsed.data;
  const { base, candidate, level } = proof.input.blast;
  if (value.sha !== candidate || value.base !== base) return ['report commit or comparison base does not match'];
  if (value.level !== level && value.level !== 'Large') return [`report level ${value.level} does not meet ${level}`];
  const plan = expectedOf(proof.input, value.level);
  return [...stepProblems(value, plan, hosted), ...caseGaps([...plan.recipes], value.journeys, proof.readArtifact)];
};
