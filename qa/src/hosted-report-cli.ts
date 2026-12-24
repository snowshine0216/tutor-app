// Thin CLI edge for checking hosted verify-tutor report.json after `npm run verify` with QA_MUTATE_ELSEWHERE=1.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hostedReportProblems } from './hosted-report';

const readReport = (latestFile: string): unknown => {
  if (!existsSync(latestFile)) return undefined;
  const dir = readFileSync(latestFile, 'utf8').trim();
  const reportFile = dir ? join(dir, 'report.json') : '';
  if (!reportFile || !existsSync(reportFile)) return undefined;
  return JSON.parse(readFileSync(reportFile, 'utf8')) as unknown;
};

const main = (): number => {
  const expectedSha = process.env.TUTOR_HEAD ?? '';
  const latestFile = process.argv[2] ?? join('qa', 'runs', 'latest');
  let report: unknown;
  try { report = readReport(latestFile); } catch {
    console.error('verify report is not valid JSON');
    return 1;
  }
  const problems = hostedReportProblems(report, expectedSha);
  if (problems.length) {
    problems.forEach((p) => console.error(`hosted report: ${p}`));
    return 1;
  }
  return 0;
};

process.exitCode = main();
