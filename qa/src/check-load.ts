// I/O edge: read one verify run, validate the shape of what was parsed, and normalise it without trusting any missing field.
import { basename } from 'node:path';
import type { TutorJourneyRow, TutorRunInput, TutorStepRow, TutorTestRow } from './check-envelope';
import { e2eProblems } from './check-e2e';
import { receiptProblems, type Receipt } from './check-receipt';
import { readArtifacts, readReceiptText } from './check-run-files';
import { correctionsCoreProblems, correctionsShapeProblems, receiptShapeProblems, reportShapeProblems, testsShapeProblems } from './check-schema';

type Parsed = { value?: unknown; problem?: string };
const tryParse = (name: string, text: string | null): Parsed => {
  if (text === null) return {};
  try { return { value: JSON.parse(text) }; } catch { return { problem: `${name} is not valid JSON` }; }
};

const asRecord = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});

// Only rows with the required string fields survive, so no envelope is ever built from a malformed row.
const validRows = (rows: unknown, fields: string[]): unknown[] =>
  (Array.isArray(rows) ? rows.filter((row) => fields.every((f) => typeof asRecord(row)[f] === 'string')) : []);

const normalise = (runDir: string, report: unknown, tests: unknown, corrections: unknown, hasCorrections: boolean): TutorRunInput => {
  const r = asRecord(report);
  const sha = typeof r.sha === 'string' ? r.sha : '';
  return {
    task: 'local', runId: basename(runDir), commit: sha,
    report: {
      sha, dirty: r.dirty !== false, ok: r.ok === true, startedAt: typeof r.startedAt === 'string' ? r.startedAt : undefined,
      steps: validRows(r.steps, ['name', 'status']) as TutorStepRow[],
      journeys: validRows(r.journeys, ['title', 'status']) as TutorJourneyRow[],
    },
    tests: testsShapeProblems(tests).length === 0 ? (tests as TutorTestRow[]) : [],
    corrections: hasCorrections && correctionsCoreProblems(corrections).length === 0 ? (corrections as TutorRunInput['corrections']) : undefined,
  };
};

export type LoadedRun = { run: TutorRunInput; structureProblems: string[]; receiptFor: (candidate: string) => string[] };

export const loadRun = (runDir: string): LoadedRun => {
  const art = readArtifacts(runDir);
  const [report, tests, corr] = [tryParse('report.json', art['report.json'] ?? null), tryParse('tests.json', art['tests.json'] ?? null), tryParse('corrections.json', art['corrections.json'] ?? null)];
  if (art['report.json'] === null) throw new Error(`${runDir}/report.json is missing`);
  const receipt = tryParse('receipt.json', readReceiptText(runDir));
  const shapeProblems = [
    ...(report.problem ? [report.problem] : reportShapeProblems(report.value)),
    ...(tests.problem ? [tests.problem] : (tests.value === undefined ? [] : testsShapeProblems(tests.value))),
    ...(corr.problem ? [corr.problem] : art['corrections.json'] === null ? [] : correctionsShapeProblems(corr.value)),
    ...(receipt.problem ? [receipt.problem] : receipt.value === undefined ? [] : receiptShapeProblems(receipt.value)),
  ];
  const run = normalise(runDir, report.value, tests.value, corr.value, art['corrections.json'] !== null);
  const structureProblems = [...shapeProblems, ...(report.problem ? [] : e2eProblems(art['e2e/e2e.json'] ?? null, run.report.journeys ?? []))];
  const id = { runId: run.runId, sha: run.report.sha, dirty: run.report.dirty, startedAt: run.report.startedAt ?? '' };
  const receiptFor = (candidate: string): string[] => (shapeProblems.length
    ? (receipt.value === undefined ? receiptProblems(null, id, candidate, art) : [])
    : receiptProblems((receipt.value ?? null) as Receipt | null, id, candidate, art));
  return { run, structureProblems, receiptFor };
};
