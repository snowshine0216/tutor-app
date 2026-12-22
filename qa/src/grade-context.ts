// Pure request construction; the caller supplies original bytes and artifact reads.
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { z } from 'zod';
import { gradeBytes, type GradeContext } from './grade';
import { proveForGrade, type Sources } from './guards/grade-proof';
import { caseGaps, evalGaps, replayInputs, OFFLINE, type Suite } from './proof-coverage';
import { acceptedFor, criterionProblems, REGISTRY } from './acceptance';
import { VERIFY_STEPS } from './steps';

const text = z.string().trim().min(1);
// A value that is later compared exactly, such as a test name: it keeps its spaces and still may not be blank.
const exact = z.string().refine((value) => value.trim() !== '', 'is blank');
const evidenceSchema = z.object({ task: text, acs: z.array(z.object({ id: text, kind: z.enum(['unit', 'api', 'ui', 'eval', 'review', 'human']), text, evidence: z.array(text) })).min(1) });
const journeySchema = z.object({
  title: exact, durationMs: z.number().default(0), status: z.literal('passed'), steps: z.array(z.object({ name: exact, path: text })),
  video: text.optional(), trace: text.optional(), end: text.optional(),
});
const reportSchema = z.object({
  sha: text, dirty: z.literal(false), ok: z.literal(true), startedAt: z.iso.datetime(),
  steps: z.array(z.object({ name: text, command: text, status: z.literal('pass') })), journeys: z.array(journeySchema).min(1),
});
const testsSchema = z.array(z.object({ file: exact, name: exact, status: z.literal('passed'), guards: z.array(exact).optional() })).min(1);
export const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');
export const evidenceCriteria = (bytes: string, task: string, accepted: readonly string[]): string[] => {
  const evidence = evidenceSchema.parse(parse(bytes));
  const ids = evidence.acs.map((ac) => ac.id);
  if (evidence.task !== task || new Set(ids).size !== ids.length) throw new Error('wrong task or duplicate criterion IDs');
  const gaps = criterionProblems(accepted, evidence.acs);
  if (gaps.length) throw new Error(gaps.join(', '));
  return accepted.map(row => row.split(':')[0]);
};
export type GradeRequestInput = {
  task: string; candidate: string; builderId: string; runId: string; policyDigest: string;
  evidenceBytes: string; reportBytes: string; testsBytes: string;
  /** The guard inputs of the candidate commit and of its reviewed base, read from Git. */
  sources: Sources;
  readArtifact: (path: string) => Buffer | undefined;
};
export const prepareGradeContext = (i: GradeRequestInput): GradeContext => {
  const accepted = acceptedFor(i.readArtifact(REGISTRY)?.toString() ?? '', i.task);
  const criteria = evidenceCriteria(i.evidenceBytes, i.task, accepted);
  const evidence = evidenceSchema.parse(parse(i.evidenceBytes));
  const report = reportSchema.parse(JSON.parse(i.reportBytes));
  const tests = testsSchema.parse(JSON.parse(i.testsBytes));
  if (report.sha !== i.candidate) throw new Error('stale report: candidate mismatch');
  if (report.steps.length !== VERIFY_STEPS.length || VERIFY_STEPS.some((required) => report.steps.filter((step) => step.name === required.name && step.command === required.command).length !== 1)) throw new Error('incomplete full verification steps');
  const refs = evidence.acs.flatMap((ac) => ac.evidence).flatMap((ref) => {
    const match = /^(test|log|eval|review):\s*(.+)$/.exec(ref);
    return match ? [match[2].split('::')[0].trim()] : [];
  });
  const journeys = report.journeys.flatMap((j) => [...j.steps.map((s) => s.path), j.video, j.trace, j.end].filter((p): p is string => p !== undefined).map((p) => `@run/${p}`));
  const map = parse(i.readArtifact('qa/feature-map.yaml')?.toString() ?? '');
  const gaps = caseGaps(map.journeys, report.journeys, () => true);
  if (gaps.length) throw new Error(gaps.join('; '));
  const suites = Object.keys(OFFLINE) as Suite[];
  const read = (path: string): Buffer => {
    const bytes = i.readArtifact(path);
    if (!bytes?.length) throw new Error(`missing grade artifact: ${path}`);
    return bytes;
  };
  const inventory = proveForGrade(i.sources, tests, read('@run/checks.json'), read('@run/corrections.json'));
  const offline = ['@run/checks.json', '@run/corrections.json', ...suites.map(s => '@run/' + s + '.json')];
  const artifacts = [...new Set([...refs, ...journeys, ...offline])].sort().map((path) => {
    const bytes = read(path);
    const suite = suites.find(s => path === '@run/' + s + '.json');
    const expected = suite && suite !== 'reading' ? JSON.parse(i.readArtifact(replayInputs[suite])?.toString() ?? 'null') : undefined;
    if (suite && evalGaps(suite, i.candidate, JSON.parse(bytes.toString()), expected).length) throw new Error('invalid ' + suite + ' evidence');
    return { path, digest: sha256(bytes) };
  });
  const evidenceDigest = sha256(gradeBytes({ evidence: sha256(i.evidenceBytes), report: sha256(i.reportBytes), tests: sha256(i.testsBytes), guards: inventory, artifacts }));
  return { task: i.task, candidate: i.candidate, builderId: i.builderId, runId: i.runId, policyDigest: i.policyDigest, criteria, evidenceDigest, runStartedAt: report.startedAt };
};
