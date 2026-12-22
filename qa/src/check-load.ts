// I/O edge: read one verify run, validate the shape of what was parsed, and normalise it without trusting any missing field.
import { basename } from 'node:path';
import type { TutorJourneyRow, TutorRunInput, TutorStepRow, TutorTestRow } from './check-envelope';
import { e2eProblems } from './check-e2e';
import { receiptProblems, type Artifacts, type Receipt } from './check-receipt';
import { readArtifacts, readReceiptText } from './check-run-files';
import { checksShapeProblems, correctionsCoreProblems, correctionsShapeProblems, receiptShapeProblems, reportShapeProblems, testsShapeProblems } from './check-schema';

type Parsed = { value?: unknown; problem?: string };
const tryParse = (name: string, text: string | null): Parsed => {
  if (text === null) return {};
  try { return { value: JSON.parse(text) }; } catch { return { problem: `${name} is not valid JSON` }; }
};

// An artifact the run does not hold is reported as missing by check-steps, not as malformed here.
const artifactProblems = (parsed: Parsed, text: string | null | undefined, shape: (v: unknown) => string[]): string[] => {
  if (parsed.problem) return [parsed.problem];
  return text === null ? [] : shape(parsed.value);
};

const asRecord = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});

// Only rows with the required string fields survive, so no envelope is ever built from a malformed row.
const validRows = (rows: unknown, fields: string[]): unknown[] =>
  (Array.isArray(rows) ? rows.filter((row) => fields.every((f) => typeof asRecord(row)[f] === 'string')) : []);

type Values = { report: unknown; tests: unknown; corrections: unknown; checks: unknown };
type Present = { corrections: boolean; checks: boolean };

const checkRows = (checks: unknown) => validRows(checks, ['id', 'status']) as NonNullable<TutorRunInput['checks']>;

const reportOf = (r: Record<string, unknown>, sha: string): TutorRunInput['report'] => ({
  sha, dirty: r.dirty !== false, ok: r.ok === true, startedAt: typeof r.startedAt === 'string' ? r.startedAt : undefined,
  steps: validRows(r.steps, ['name', 'status']) as TutorStepRow[],
  journeys: validRows(r.journeys, ['title', 'status']) as TutorJourneyRow[],
});

const normalise = (runDir: string, v: Values, present: Present): TutorRunInput => {
  const r = asRecord(v.report);
  const sha = typeof r.sha === 'string' ? r.sha : '';
  const readable = present.corrections && correctionsCoreProblems(v.corrections).length === 0;
  return {
    task: 'local', runId: basename(runDir), commit: sha, report: reportOf(r, sha),
    tests: testsShapeProblems(v.tests).length === 0 ? (v.tests as TutorTestRow[]) : [],
    corrections: readable ? (v.corrections as TutorRunInput['corrections']) : undefined,
    checks: present.checks ? checkRows(v.checks) : undefined,
  };
};

export type LoadedRun = { run: TutorRunInput; structureProblems: string[]; receiptFor: (candidate: string) => string[] };

export const loadRun = (runDir: string): LoadedRun => {
  const art = readArtifacts(runDir);
  const receipt = tryParse('receipt.json', readReceiptText(runDir));
  const [report, tests, corr, checks] = ['report.json', 'tests.json', 'corrections.json', 'checks.json'].map((name) => tryParse(name, art[name] ?? null));
  if (art['report.json'] === null) throw new Error(`${runDir}/report.json is missing`);
  const shapeProblems = [
    ...(report.problem ? [report.problem] : reportShapeProblems(report.value)),
    ...(tests.problem ? [tests.problem] : (tests.value === undefined ? [] : testsShapeProblems(tests.value))),
    ...artifactProblems(corr, art['corrections.json'], correctionsShapeProblems),
    ...artifactProblems(checks, art['checks.json'], checksShapeProblems),
    ...(receipt.problem ? [receipt.problem] : receipt.value === undefined ? [] : receiptShapeProblems(receipt.value)),
  ];
  const present = { corrections: art['corrections.json'] !== null, checks: art['checks.json'] !== null };
  const run = normalise(runDir, { report: report.value, tests: tests.value, corrections: corr.value, checks: checks.value }, present);
  const structureProblems = [...shapeProblems, ...(report.problem ? [] : e2eProblems(art['e2e/e2e.json'] ?? null, run.report.journeys ?? []))];
  return { run, structureProblems, receiptFor: receiptReader(run, receipt.value, shapeProblems.length > 0, art) };
};

const receiptReader = (run: TutorRunInput, receipt: unknown, malformed: boolean, art: Artifacts) => (candidate: string): string[] => {
  const id = { runId: run.runId, sha: run.report.sha, dirty: run.report.dirty, startedAt: run.report.startedAt ?? '' };
  if (!malformed) return receiptProblems((receipt ?? null) as Receipt | null, id, candidate, art);
  return receipt === undefined ? receiptProblems(null, id, candidate, art) : [];
};
