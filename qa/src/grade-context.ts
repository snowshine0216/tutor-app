// Pure request construction; the caller supplies original bytes and artifact reads.
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { z } from 'zod';
import { gradeBytes, type GradeContext } from './grade';
import { VERIFY_STEPS } from './steps';

const text = z.string().trim().min(1);
const evidenceSchema = z.object({ task: text, acs: z.array(z.object({ id: text, kind: z.enum(['unit', 'api', 'ui', 'eval', 'review', 'human']), text, evidence: z.array(text) })).min(1) });
const journeySchema = z.object({
  title: text, status: z.literal('passed'), steps: z.array(z.object({ name: text, path: text })),
  video: text.optional(), trace: text.optional(), end: text.optional(),
});
const reportSchema = z.object({
  sha: text, dirty: z.literal(false), ok: z.literal(true), startedAt: z.iso.datetime(),
  steps: z.array(z.object({ name: text, command: text, status: z.literal('pass') })), journeys: z.array(journeySchema),
});
const testsSchema = z.array(z.object({ file: text, name: text, status: z.literal('passed') })).min(1);
export const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');
export const evidenceCriteria = (bytes: string, task: string): string[] => {
  const evidence = evidenceSchema.parse(parse(bytes));
  const ids = evidence.acs.map((ac) => ac.id);
  if (evidence.task !== task || new Set(ids).size !== ids.length) throw new Error('wrong task or duplicate criterion IDs');
  return ids;
};
export type GradeRequestInput = {
  task: string; candidate: string; builderId: string; runId: string; policyDigest: string;
  evidenceBytes: string; reportBytes: string; testsBytes: string;
  readArtifact: (path: string) => Buffer | undefined;
};
export const prepareGradeContext = (i: GradeRequestInput): GradeContext => {
  const criteria = evidenceCriteria(i.evidenceBytes, i.task);
  const evidence = evidenceSchema.parse(parse(i.evidenceBytes));
  const report = reportSchema.parse(JSON.parse(i.reportBytes));
  testsSchema.parse(JSON.parse(i.testsBytes));
  if (report.sha !== i.candidate) throw new Error('stale report: candidate mismatch');
  if (report.steps.length !== VERIFY_STEPS.length || VERIFY_STEPS.some((required) => report.steps.filter((step) => step.name === required.name && step.command === required.command).length !== 1)) throw new Error('incomplete full verification steps');
  const refs = evidence.acs.flatMap((ac) => ac.evidence).flatMap((ref) => {
    const match = /^(test|log|eval|review):\s*(.+)$/.exec(ref);
    return match ? [match[2].split('::')[0].trim()] : [];
  });
  const journeys = report.journeys.flatMap((j) => [...j.steps.map((s) => s.path), j.video, j.trace, j.end].filter((p): p is string => p !== undefined).map((p) => `@run/${p}`));
  const offline = ['corrections.json', 'grading.json', 'practice.json', 'reading.json', 'worksheets.json'].map((p) => `@run/${p}`);
  const artifacts = [...new Set([...refs, ...journeys, ...offline])].sort().map((path) => {
    const bytes = i.readArtifact(path);
    if (!bytes) throw new Error(`missing grade artifact: ${path}`);
    return { path, digest: sha256(bytes) };
  });
  const evidenceDigest = sha256(gradeBytes({ evidence: sha256(i.evidenceBytes), report: sha256(i.reportBytes), tests: sha256(i.testsBytes), artifacts }));
  return { task: i.task, candidate: i.candidate, builderId: i.builderId, runId: i.runId, policyDigest: i.policyDigest, criteria, evidenceDigest, runStartedAt: report.startedAt };
};
