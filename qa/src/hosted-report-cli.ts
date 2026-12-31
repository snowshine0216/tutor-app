// Thin CLI edge for checking hosted verify-tutor report.json after `npm run verify` with QA_MUTATE_ELSEWHERE=1.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { repoRoot } from './checks/repo-files';
import { byPath, changedPaths } from './blast/git-diff';
import { ciBase } from './blast/plan';
import { verificationProof } from './blast/proof-files';
import { readArtifacts, readReceiptText } from './check-run-files';
import { EVIDENCE_PATH, hostedEvidenceProblems, hostedReceiptProblems, hostedReportProblems, hostedTestsProblems, type EvidenceEntry } from './hosted-report';
import { renderHostedSummary } from './hosted-summary';
import { printThenExit } from './print-exit';

type Parsed = { value?: unknown; error?: string };

const parseArtifact = (name: string, text: string | null): Parsed => {
  if (text === null) return {};
  try { return { value: JSON.parse(text) as unknown }; }
  catch (error) { return { error: `invalid ${name}: ${error instanceof Error ? error.message : 'parse error'}` }; }
};

const tryReadReceipt = (dir: string): Parsed => {
  try { return parseArtifact('receipt.json', readReceiptText(dir)); }
  catch (error) { return { error: `invalid receipt.json: ${error instanceof Error ? error.message : 'unreadable'}` }; }
};

const readLatest = (latestFile: string) => {
  if (!existsSync(latestFile)) return undefined;
  const dir = readFileSync(latestFile, 'utf8').trim();
  if (!dir) return undefined;
  const art = readArtifacts(dir);
  if (art['report.json'] === null) return undefined;
  return {
    dir,
    art,
    parsedReport: parseArtifact('report.json', art['report.json']),
    parsedTests: parseArtifact('tests.json', art['tests.json']),
    receipt: tryReadReceipt(dir),
  };
};

type CliArgs = { ok: true; full: boolean; latestFile: string } | { ok: false; error: string };

const parseArgs = (args: readonly string[]): CliArgs => {
  const flags = args.filter((a) => a.startsWith('-'));
  const unknown = flags.find((a) => a !== '--full');
  if (unknown) return { ok: false, error: `unknown flag: ${unknown}` };
  const paths = args.filter((a) => !a.startsWith('-'));
  if (paths.length > 1) return { ok: false, error: `unexpected argument: ${paths[1]}` };
  return { ok: true, full: flags.includes('--full'), latestFile: paths[0] ?? join('qa', 'runs', 'latest') };
};

const readChangedEvidence = (root: string, base: string, candidate: string): EvidenceEntry[] => {
  const changed = changedPaths(root, base, candidate, false).filter((c) => !c.deleted && EVIDENCE_PATH.test(c.path));
  if (changed.length === 0) return [];
  const readable = new Set(changed.filter((c) => !c.special).map((c) => c.path));
  const blobs = readable.size ? byPath(root, candidate, (p) => readable.has(p)) : {};
  return changed.map((c) => ({ path: c.path, text: c.special ? undefined : blobs[c.path] }));
};

const checkLatest = (file: string, sha: string, full: boolean): { problems: string[]; report?: unknown; tests?: unknown } => {
  try {
    const latest = readLatest(file);
    if (!latest) return { problems: ['no verify report found'] };
    const base = ciBase();
    const root = repoRoot();
    const proof = verificationProof(root, latest.dir, { base, candidate: sha, ...(full ? { full: true } : {}) });
    const { value: report, error: reportError } = latest.parsedReport;
    const reportProblems = reportError ? [reportError] : hostedReportProblems(report, sha, proof, full);
    const testProblems = latest.parsedTests.error ? [latest.parsedTests.error] : hostedTestsProblems(latest.parsedTests.value);
    const evidenceProblems = hostedEvidenceProblems(readChangedEvidence(root, proof.input.blast.base ?? base, proof.input.blast.candidate), latest.parsedTests.value);
    const recProblems = hostedReceiptProblems(latest.receipt.value, latest.receipt.error, basename(latest.dir), report, sha, latest.art);
    return { problems: [...reportProblems, ...testProblems, ...evidenceProblems, ...recProblems], report, tests: latest.parsedTests.value };
  } catch (error) {
    return { problems: [error instanceof Error ? error.message : 'invalid verify report'] };
  }
};

const writeSummary = (text: string): void => {
  if (text && process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
};

const parsed = parseArgs(process.argv.slice(2));
if (!parsed.ok) {
  printThenExit(`${parsed.error}\n`, 2, process.stderr);
} else {
  const result = checkLatest(parsed.latestFile, process.env.TUTOR_HEAD ?? '', parsed.full);
  const summary = renderHostedSummary(result);
  writeSummary(summary);
  if (result.problems.length) printThenExit(summary, 1, process.stderr);
  else if (summary) printThenExit(summary, 0, process.stdout);
  else process.exitCode = 0;
}
