// Thin CLI edge for checking hosted verify-tutor report.json after `npm run verify` with QA_MUTATE_ELSEWHERE=1.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './checks/repo-files';
import { ciBase } from './blast/plan';
import { verificationProof } from './blast/proof-files';
import { hostedReportProblems } from './hosted-report';

const readReport = (latestFile: string): { report: unknown; dir: string } | undefined => {
  if (!existsSync(latestFile)) return undefined;
  const dir = readFileSync(latestFile, 'utf8').trim();
  const reportFile = dir ? join(dir, 'report.json') : '';
  if (!reportFile || !existsSync(reportFile)) return undefined;
  return { report: JSON.parse(readFileSync(reportFile, 'utf8')) as unknown, dir };
};

const main = (): number => {
  const expectedSha = process.env.TUTOR_HEAD ?? '';
  const latestFile = process.argv[2] ?? join('qa', 'runs', 'latest');
  const problems = checkLatest(latestFile, expectedSha);
  if (problems.length) {
    problems.forEach((p) => console.error(`hosted report: ${p}`));
    return 1;
  }
  return 0;
};

const checkLatest = (file: string, sha: string): string[] => {
  try {
    const latest = readReport(file);
    if (!latest) return ['no verify report found'];
    const proof = verificationProof(repoRoot(), latest.dir, { base: ciBase(), candidate: sha });
    return hostedReportProblems(latest.report, sha, proof);
  } catch (error) { return [error instanceof Error ? error.message : 'invalid verify report']; }
};

process.exitCode = main();
