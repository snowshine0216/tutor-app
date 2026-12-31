// Thin CLI edge for checking hosted verify-tutor report.json after `npm run verify` with QA_MUTATE_ELSEWHERE=1.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './checks/repo-files';
import { ciBase } from './blast/plan';
import { verificationProof } from './blast/proof-files';
import { hostedReportProblems } from './hosted-report';
import { renderHostedSummary } from './hosted-summary';
import { printThenExit } from './print-exit';

const readJson = (path: string): unknown => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as unknown : undefined);

const readTests = (path: string): { tests?: unknown; problem?: string } => {
  if (!existsSync(path)) return {};
  try { return { tests: JSON.parse(readFileSync(path, 'utf8')) as unknown }; }
  catch (error) { return { problem: `invalid tests.json: ${error instanceof Error ? error.message : 'parse error'}` }; }
};

const readLatest = (latestFile: string): { report: unknown; tests: unknown; dir: string; extra: string[] } | undefined => {
  if (!existsSync(latestFile)) return undefined;
  const dir = readFileSync(latestFile, 'utf8').trim();
  const reportFile = dir ? join(dir, 'report.json') : '';
  if (!reportFile || !existsSync(reportFile)) return undefined;
  const { tests, problem } = readTests(join(dir, 'tests.json'));
  return { report: readJson(reportFile), tests, dir, extra: problem ? [problem] : [] };
};

const checkLatest = (file: string, sha: string): { problems: string[]; report?: unknown; tests?: unknown } => {
  try {
    const latest = readLatest(file);
    if (!latest) return { problems: ['no verify report found'] };
    const proof = verificationProof(repoRoot(), latest.dir, { base: ciBase(), candidate: sha });
    return { problems: [...hostedReportProblems(latest.report, sha, proof), ...latest.extra], report: latest.report, tests: latest.tests };
  } catch (error) {
    return { problems: [error instanceof Error ? error.message : 'invalid verify report'] };
  }
};

const writeSummary = (text: string): void => {
  if (text && process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
};

const expectedSha = process.env.TUTOR_HEAD ?? '';
const latestFile = process.argv[2] ?? join('qa', 'runs', 'latest');
const result = checkLatest(latestFile, expectedSha);
const summary = renderHostedSummary(result);
writeSummary(summary);
if (result.problems.length) printThenExit(summary, 1, process.stderr);
else if (summary) printThenExit(summary, 0, process.stdout);
else process.exitCode = 0;
