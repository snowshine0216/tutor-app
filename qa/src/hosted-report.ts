// Pure: validate the report.json and tests.json produced by hosted `verify-tutor` (QA_MUTATE_ELSEWHERE=1).
import { parse } from 'yaml';
import { selectedReportProblems, type VerificationProof } from './blast/report-proof';
import { receiptProblems, type Artifacts, type Receipt } from './check-receipt';
import { NOT_RUN_TEST_STATUSES, receiptShapeProblems, testsShapeProblems } from './check-schema';
import { testProblem, type TestRow } from './evidence';
import { evidenceSchema } from './grade-context';
import { VERIFY_STEPS } from './steps';

const EXPECTED_SKIP = 'mutate';
const EXPECTED_NAMES: readonly string[] = VERIFY_STEPS.map((s) => s.name);

type RawStep = { name?: unknown; status?: unknown };
type RawReport = Record<string, unknown>;

const isRecord = (v: unknown): v is RawReport => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const stepName = (s: unknown): string => (isRecord(s) && typeof (s as RawStep).name === 'string' ? (s as RawStep).name as string : '');
const stepStatus = (s: unknown): string => (isRecord(s) && typeof (s as RawStep).status === 'string' ? (s as RawStep).status as string : '');

const skipProblems = (skipped: unknown): string[] => {
  if (!Array.isArray(skipped)) return ['report.skipped must be an array'];
  if (skipped.length === 0) return ['QA_MUTATE_ELSEWHERE=1 was not applied: expected skipped to be ["mutate"], got []'];
  if (skipped.length !== 1 || skipped[0] !== EXPECTED_SKIP) return [`expected skipped to be exactly ["${EXPECTED_SKIP}"], got ${JSON.stringify(skipped)}`];
  return [];
};

const stepOrderProblems = (names: readonly string[]): string[] => {
  const missing = EXPECTED_NAMES.filter((n) => !names.includes(n)).map((n) => `missing step "${n}"`);
  const extra = names.filter((n) => !EXPECTED_NAMES.includes(n)).map((n) => `unexpected step "${n}"`);
  const dups = EXPECTED_NAMES.filter((n) => names.filter((x) => x === n).length > 1).map((n) => `duplicate step "${n}"`);
  const shape = [...missing, ...extra, ...dups];
  if (shape.length) return shape;
  const wrongOrder = names.some((n, i) => n !== EXPECTED_NAMES[i]);
  return wrongOrder ? [`steps out of order: expected ${EXPECTED_NAMES.join(', ')}, got ${names.join(', ')}`] : [];
};

const stepStatusProblems = (steps: readonly unknown[]): string[] =>
  steps.flatMap((s) => {
    const name = stepName(s);
    const status = stepStatus(s);
    const expected = name === EXPECTED_SKIP ? 'skip' : 'pass';
    return EXPECTED_NAMES.includes(name) && status !== expected ? [`step "${name}" expected ${expected}, got ${status || 'missing'}`] : [];
  });

const metaProblems = (r: RawReport, expectedSha: string): string[] => [
  ...(r.sha === expectedSha ? [] : [`report commit ${String(r.sha)} does not match expected ${expectedSha}`]),
  ...(r.dirty === false ? [] : ['verify report came from a dirty tree']),
  ...(r.ok === false ? [] : ['report.ok must be false when mutate is skipped']),
  ...(Array.isArray(r.failed) && r.failed.length === 0 ? [] : [`report has failed steps: ${JSON.stringify(r.failed)}`]),
  ...skipProblems(r.skipped),
];

export const failedTestProblem = (file: string, name: string): string => `failed test "${file} :: ${name}"`;
export const duplicateTestProblem = (file: string, name: string): string => `duplicate test "${file} :: ${name}"`;
export const notRunTestProblem = (file: string, name: string, status: string): string =>
  `test did not run "${file} :: ${name}" (${status})`;
export const isNotRunStatus = (status: unknown): status is string =>
  typeof status === 'string' && NOT_RUN_TEST_STATUSES.includes(status);

const testProblemFor = (t: unknown): string[] => {
  if (!isRecord(t)) return [];
  if (t.status === 'failed') return [failedTestProblem(str(t.file), str(t.name))];
  if (isNotRunStatus(t.status)) return [notRunTestProblem(str(t.file), str(t.name), t.status)];
  return [];
};

const failedTestProblems = (tests: readonly unknown[]): string[] =>
  [...new Set(tests.flatMap(testProblemFor))];

const duplicateTestProblems = (tests: readonly unknown[]): string[] => {
  const seen = new Map<string, { file: string; name: string; count: number; hasPassed: boolean }>();
  for (const t of tests) {
    if (!isRecord(t) || typeof t.file !== 'string' || typeof t.name !== 'string') continue;
    if (!t.file.trim() || !t.name.trim()) continue;
    const key = JSON.stringify([t.file, t.name]);
    const prev = seen.get(key) ?? { file: t.file, name: t.name, count: 0, hasPassed: false };
    seen.set(key, { ...prev, count: prev.count + 1, hasPassed: prev.hasPassed || t.status === 'passed' });
  }
  return [...seen.values()].filter((e) => e.count > 1 && e.hasPassed).map((e) => duplicateTestProblem(e.file, e.name));
};

export const hostedTestsProblems = (tests: unknown): string[] => {
  if (tests === undefined) return ['missing tests.json'];
  if (!Array.isArray(tests)) return testsShapeProblems(tests);
  if (tests.length === 0) return ['tests.json is empty'];
  return [...failedTestProblems(tests), ...duplicateTestProblems(tests), ...testsShapeProblems(tests)];
};

const runIdentityOf = (runId: string, report: unknown) => {
  const r = isRecord(report) ? report : {};
  return {
    runId,
    sha: typeof r.sha === 'string' ? r.sha : '',
    dirty: r.dirty !== false,
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : '',
  };
};

export const hostedReceiptProblems = (
  receipt: unknown,
  receiptError: string | undefined,
  runId: string,
  report: unknown,
  candidateSha: string,
  artifacts: Artifacts,
): string[] => {
  if (!candidateSha) return [];
  if (receiptError) return [receiptError];
  const id = runIdentityOf(runId, report);
  if (receipt === undefined) return receiptProblems(null, id, candidateSha, artifacts);
  const shape = receiptShapeProblems(receipt);
  return shape.length ? shape : receiptProblems(receipt as Receipt, id, candidateSha, artifacts);
};

const fullLevelProblems = (report: unknown, full: boolean): string[] => {
  if (!full || !isRecord(report)) return [];
  return report.level === 'Small' || report.level === 'Medium'
    ? [`report level ${report.level} does not meet Large, the full run was requested`]
    : [];
};

export const EVIDENCE_PATH = /^qa\/evidence\/T[^/]*\.yaml$/;
export type EvidenceEntry = { path: string; text?: string };

const isTestRow = (v: unknown): v is TestRow =>
  isRecord(v) && typeof v.file === 'string' && typeof v.name === 'string' && typeof v.status === 'string';

type ParsedEvidence = { ok: true; file: ReturnType<typeof evidenceSchema.parse> } | { ok: false; error: string };
const parseEvidenceEntry = ({ path, text }: EvidenceEntry): ParsedEvidence => {
  if (text === undefined) return { ok: false, error: `${path}: unreadable evidence file` };
  try { return { ok: true, file: evidenceSchema.parse(parse(text)) }; }
  catch (err) { return { ok: false, error: `${path}: unreadable evidence file (${err instanceof Error ? err.message.split('\n')[0] : 'parse error'})` }; }
};

const citedProblemsInFile = (entry: EvidenceEntry, tests: readonly TestRow[] | undefined): string[] => {
  const parsed = parseEvidenceEntry(entry);
  if (!parsed.ok) return [parsed.error];
  const expectedTask = entry.path.slice('qa/evidence/'.length, -'.yaml'.length);
  if (parsed.file.task !== expectedTask) return [`${entry.path}: task mismatch (${parsed.file.task})`];
  return parsed.file.acs.flatMap((ac) => ac.evidence.flatMap((ref) => {
    const match = /^test:\s*(.*)$/.exec(ref);
    const problem = match ? testProblem(ac, match[1], tests) : null;
    return problem ? [`${entry.path}: ${problem}`] : [];
  }));
};

export const hostedEvidenceProblems = (entries: readonly EvidenceEntry[], tests: unknown): string[] => {
  if (entries.length === 0) return [];
  const rows = Array.isArray(tests) ? tests.filter(isTestRow) : undefined;
  return entries.flatMap((entry) => citedProblemsInFile(entry, rows));
};

export const hostedReportProblems = (report: unknown, expectedSha: string, proof?: VerificationProof, full = false): string[] => {
  if (!expectedSha) return ['missing expected commit SHA (TUTOR_HEAD)'];
  if (proof) {
    if (proof.input.blast.candidate !== expectedSha) return ['unexpected verification candidate'];
    const levelProblems = fullLevelProblems(report, full);
    return [...levelProblems, ...selectedReportProblems(report, proof, true)];
  }
  if (!isRecord(report)) return ['no verify report found'];
  const steps = Array.isArray(report.steps) ? report.steps : [];
  return [
    ...fullLevelProblems(report, full),
    ...metaProblems(report, expectedSha),
    ...(Array.isArray(report.steps) ? [] : ['report.steps must be an array']),
    ...stepOrderProblems(steps.map(stepName)),
    ...stepStatusProblems(steps),
  ];
};
