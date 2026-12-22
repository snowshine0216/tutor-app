// Pure request construction; the caller supplies original bytes and artifact reads.
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { z } from 'zod';
import { gradeBytes, type GradeContext } from './grade';
import { assessCorrections, type Binding } from './correction-proof';
import { LEDGER_FILE, parseLedger } from './checks/corrections';
import { CHECKS } from './checks/index';
import { caseGaps, evalGaps, replayInput, OFFLINE, type Suite } from './proof-coverage';
import { acceptedFor, criterionProblems, REGISTRY } from './acceptance';
import { VERIFY_STEPS } from './steps';

const text = z.string().trim().min(1);
const bindingSchema = z.array(z.object({ id: text, ref: text, names: z.array(text).min(1) }));
const correctionsSummarySchema = z.object({
  rows: z.number().int().positive(),
  groups: z.number().int().nonnegative(),
  members: z.number().int().nonnegative(),
  problems: z.array(text).length(0),
});
const CASES_FILE = 'qa/correction-cases.json';
const evidenceSchema = z.object({ task: text, acs: z.array(z.object({ id: text, kind: z.enum(['unit', 'api', 'ui', 'eval', 'review', 'human']), text, evidence: z.array(text) })).min(1) });
const journeySchema = z.object({
  title: text, durationMs: z.number().default(0), status: z.literal('passed'), steps: z.array(z.object({ name: text, path: text })),
  video: text.optional(), trace: text.optional(), end: text.optional(),
});
const reportSchema = z.object({
  sha: text, dirty: z.literal(false), ok: z.literal(true), startedAt: z.iso.datetime(),
  steps: z.array(z.object({ name: text, command: text, status: z.literal('pass') })), journeys: z.array(journeySchema).min(1),
});
const testsSchema = z.array(z.object({ file: text, name: text, status: z.literal('passed') })).min(1);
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
  readArtifact: (path: string) => Buffer | undefined;
};
// The recorded replies a suite's evidence must match; scripted suites have none.
const replayed = (read: (path: string) => Buffer | undefined, suite: Suite): unknown => {
  const input = replayInput(suite);
  return input ? JSON.parse(read(input)?.toString() ?? 'null') : undefined;
};

export const prepareGradeContext = (i: GradeRequestInput): GradeContext => {
  const accepted = acceptedFor(i.readArtifact(REGISTRY)?.toString() ?? '', i.task);
  const criteria = evidenceCriteria(i.evidenceBytes, i.task, accepted);
  const evidence = evidenceSchema.parse(parse(i.evidenceBytes));
  const report = reportSchema.parse(JSON.parse(i.reportBytes));
  const tests = testsSchema.parse(JSON.parse(i.testsBytes));
  if (report.sha !== i.candidate) throw new Error('stale report: candidate mismatch');
  if (report.steps.length !== VERIFY_STEPS.length || VERIFY_STEPS.some((required) => report.steps.filter((step) => step.name === required.name && step.command === required.command).length !== 1)) throw new Error('incomplete full verification steps');
  const ledgerBytes = i.readArtifact(LEDGER_FILE);
  const bindingsBytes = i.readArtifact(CASES_FILE);
  if (!ledgerBytes?.length || !bindingsBytes?.length) throw new Error('missing correction ledger or case registry');
  const bindings: readonly Binding[] = bindingSchema.parse(JSON.parse(bindingsBytes.toString()));
  const recomputed = assessCorrections(parseLedger(ledgerBytes.toString()), bindings, tests, CHECKS.map((c) => c.id));
  if (recomputed.problems.length) throw new Error(`invalid corrections proof: ${recomputed.problems.join('; ')}`);
  const refs = evidence.acs.flatMap((ac) => ac.evidence).flatMap((ref) => {
    const match = /^(test|log|eval|review):\s*(.+)$/.exec(ref);
    return match ? [match[2].split('::')[0].trim()] : [];
  });
  const journeys = report.journeys.flatMap((j) => [...j.steps.map((s) => s.path), j.video, j.trace, j.end].filter((p): p is string => p !== undefined).map((p) => `@run/${p}`));
  const map = parse(i.readArtifact('qa/feature-map.yaml')?.toString() ?? '');
  const gaps = caseGaps(map.journeys, report.journeys, () => true);
  if (gaps.length) throw new Error(gaps.join('; '));
  const suites = Object.keys(OFFLINE) as Suite[];
  const offline = [LEDGER_FILE, CASES_FILE, '@run/corrections.json', ...suites.map(s => '@run/' + s + '.json')];
  const artifacts = [...new Set([...refs, ...journeys, ...offline])].sort().map((path) => {
    const bytes = i.readArtifact(path);
    if (!bytes?.length) throw new Error(`missing grade artifact: ${path}`);
    if (path === '@run/corrections.json') {
      const recorded = correctionsSummarySchema.parse(JSON.parse(bytes.toString()));
      if (recorded.rows !== recomputed.rows || recorded.groups !== recomputed.groups || recorded.members !== recomputed.members) {
        throw new Error('corrections summary mismatch');
      }
    }
    const suite = suites.find(s => path === '@run/' + s + '.json');
    if (suite && evalGaps(suite, i.candidate, JSON.parse(bytes.toString()), replayed(i.readArtifact, suite)).length) throw new Error('invalid ' + suite + ' evidence');
    return { path, digest: sha256(bytes) };
  });
  const evidenceDigest = sha256(gradeBytes({ evidence: sha256(i.evidenceBytes), report: sha256(i.reportBytes), tests: sha256(i.testsBytes), artifacts }));
  return { task: i.task, candidate: i.candidate, builderId: i.builderId, runId: i.runId, policyDigest: i.policyDigest, criteria, evidenceDigest, runStartedAt: report.startedAt };
};
