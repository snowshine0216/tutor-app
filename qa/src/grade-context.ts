// Pure request construction; the caller supplies original bytes and artifact reads.
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { z } from 'zod';
import { gradeBytes, type GradeContext } from './grade';
import { proveForGrade, type Sources } from './guards/grade-proof';
import { caseGaps, evalGaps, expectedOf, OFFLINE, type Suite } from './proof-coverage';
import { acceptedFor, criterionProblems, REGISTRY } from './acceptance';
import { selectedReportProblems, type VerificationProof } from './blast/report-proof';
import { VERIFY_STEPS } from './steps';

const text = z.string().trim().min(1);
// A value that is later compared exactly, such as a test name: it keeps its spaces and still may not be blank.
const exact = z.string().refine((value) => value.trim() !== '', 'is blank');
export const evidenceSchema = z.object({ task: text, acs: z.array(z.object({ id: text, kind: z.enum(['unit', 'api', 'ui', 'eval', 'review', 'human']), text, evidence: z.array(text) })).min(1) });
const journeySchema = z.object({
  title: exact, durationMs: z.number().default(0), status: z.literal('passed'), steps: z.array(z.object({ name: exact, path: text })),
  video: text.optional(), trace: text.optional(), end: text.optional(),
});
const reportSchema = z.object({
  sha: text, dirty: z.literal(false), ok: z.literal(true), startedAt: z.iso.datetime(),
  steps: z.array(z.object({ name: text, command: text, status: z.enum(['pass', 'skip']) })), journeys: z.array(journeySchema).min(1),
});
const testsSchema = z.array(z.object({ file: exact, name: exact, status: exact, guards: z.array(exact).optional() })).min(1);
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
  verification?: VerificationProof;
  readArtifact: (path: string) => Buffer | undefined;
};
export const prepareGradeContext = (i: GradeRequestInput): GradeContext => {
  const accepted = acceptedFor(i.readArtifact(REGISTRY)?.toString() ?? '', i.task);
  const criteria = evidenceCriteria(i.evidenceBytes, i.task, accepted);
  const report = readReport(i);
  const tests = testsSchema.parse(JSON.parse(i.testsBytes));
  const read = artifactReader(i);
  const inventory = proveForGrade(i.sources, tests, read('@run/checks.json'), read('@run/corrections.json'));
  const artifacts = inventoryArtifacts(i, report, read);
  const evidenceDigest = sha256(gradeBytes({ evidence: sha256(i.evidenceBytes), report: sha256(i.reportBytes), tests: sha256(i.testsBytes), guards: inventory, artifacts }));
  return { task: i.task, candidate: i.candidate, builderId: i.builderId, runId: i.runId, policyDigest: i.policyDigest, criteria, evidenceDigest, runStartedAt: report.startedAt };
};

const readReport = (i: GradeRequestInput) => {
  const raw = JSON.parse(i.reportBytes);
  validateSelectedGrade(raw, i.verification);
  const report = reportSchema.parse(raw);
  if (report.sha !== i.candidate) throw new Error('stale report: candidate mismatch');
  if (!i.verification) requireFullSteps(report.steps);
  const map = parse(i.readArtifact('qa/feature-map.yaml')?.toString() ?? '');
  const gaps = caseGaps(map.journeys, report.journeys, path => i.readArtifact('@run/' + path));
  if (gaps.length) throw new Error(gaps.join('; '));
  return report;
};

const evidenceRefs = (bytes: string) => evidenceSchema.parse(parse(bytes)).acs.flatMap(ac => ac.evidence).flatMap(ref => {
  const match = /^(test|log|eval|review):\s*(.+)$/.exec(ref);
  return match ? [match[2].split('::')[0].trim()] : [];
});

const artifactReader = (i: GradeRequestInput) => (path: string) => {
  const bytes = i.readArtifact(path);
  if (!bytes?.length) throw new Error(`missing grade artifact: ${path}`);
  return bytes;
};

const inventoryArtifacts = (i: GradeRequestInput, report: z.output<typeof reportSchema>, read: ReturnType<typeof artifactReader>) => {
  const refs = evidenceRefs(i.evidenceBytes);
  const journeys = report.journeys.flatMap(j => [...j.steps.map(s => s.path), j.video, j.trace, j.end].filter(p => p !== undefined).map(p => `@run/${p}`));
  const suites = Object.keys(OFFLINE) as Suite[];
  const offline = ['@run/checks.json', '@run/corrections.json', ...suites.map(s => '@run/' + s + '.json')];
  return [...new Set([...refs, ...journeys, ...offline])].sort().map(path => {
    const bytes = read(path);
    const suite = suites.find(s => path === '@run/' + s + '.json');
    if (suite && evalGaps(suite, i.candidate, JSON.parse(bytes.toString()), expectedOf(suite, p => i.readArtifact(p)?.toString())).length) throw new Error('invalid ' + suite + ' evidence');
    return { path, digest: sha256(bytes) };
  });
};

const validateSelectedGrade = (raw: unknown, proof?: VerificationProof) => {
  if (!proof) return;
  const gaps = selectedReportProblems(raw, proof);
  if (gaps.length) throw new Error(gaps.join('; '));
};

const requireFullSteps = (steps: z.output<typeof reportSchema>['steps']) => {
  const matches = (expected: typeof VERIFY_STEPS[number]) => steps.filter(step =>
    step.name === expected.name && step.command === expected.command && step.status === 'pass').length === 1;
  if (steps.length !== VERIFY_STEPS.length || !VERIFY_STEPS.every(matches)) throw new Error('incomplete full verification steps');
};
