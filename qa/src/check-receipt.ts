// Pure: a run receipt binds a verify run's identity to the exact bytes of its result artifacts.
import { createHash } from 'node:crypto';

export const RECEIPT_FILE = 'receipt.json';
export const RECEIPT_SCHEMA = 'tutor/run-receipt-v1';
export const REQUIRED_ARTIFACTS = ['report.json', 'tests.json', 'corrections.json', 'checks.json'] as const;
export const OPTIONAL_ARTIFACTS = ['e2e/e2e.json'] as const;
export const ALL_ARTIFACTS: readonly string[] = [...REQUIRED_ARTIFACTS, ...OPTIONAL_ARTIFACTS];

export type Artifacts = Record<string, string | null>;
export type RunIdentity = { runId: string; sha: string; dirty: boolean; startedAt: string };
export type Receipt = RunIdentity & { schema: string; files: Record<string, string> };

export const sha256Hex = (text: string): string => createHash('sha256').update(text).digest('hex');

export const buildReceipt = (id: RunIdentity, artifacts: Artifacts): Receipt => ({
  schema: RECEIPT_SCHEMA,
  ...id,
  files: Object.fromEntries(Object.entries(artifacts).flatMap(([name, text]) => (text === null ? [] : [[name, sha256Hex(text)]]))),
});

const identityProblems = (r: Receipt, want: RunIdentity): string[] =>
  (['runId', 'sha', 'dirty', 'startedAt'] as const)
    .filter((k) => r[k] !== want[k])
    .map((k) => `receipt ${k} ${JSON.stringify(r[k])} does not match the run (${JSON.stringify(want[k])})`);

const fileProblems = (r: Receipt, artifacts: Artifacts): string[] =>
  ALL_ARTIFACTS.flatMap((name) => {
    const text = artifacts[name] ?? null;
    const hash = r.files?.[name];
    if (text === null) return hash === undefined ? [] : [`receipt lists ${name} but the file is missing`];
    if (hash === undefined) return [`${name} is not covered by the receipt`];
    return hash === sha256Hex(text) ? [] : [`${name} does not match its receipt hash`];
  });

export const receiptProblems = (
  receipt: Receipt | null,
  want: RunIdentity,
  candidateSha: string,
  artifacts: Artifacts,
): string[] => {
  if (!receipt) return [`${RECEIPT_FILE} is missing: the artifacts cannot be tied to this run`];
  return [
    ...(receipt.schema === RECEIPT_SCHEMA ? [] : [`receipt schema ${receipt.schema} is not ${RECEIPT_SCHEMA}`]),
    ...(receipt.sha === candidateSha ? [] : [`receipt sha ${receipt.sha} is not the candidate ${candidateSha}`]),
    ...identityProblems(receipt, want),
    ...REQUIRED_ARTIFACTS.filter((n) => receipt.files?.[n] === undefined).map((n) => `receipt does not cover ${n}`),
    ...fileProblems(receipt, artifacts),
  ];
};
