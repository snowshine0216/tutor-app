import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { buildReport } from '../report';
import { exampleJourney, pngFixture } from '../grade-fixture';
import { ALL_LOCAL_MUTATION_SETS } from './mutations';
import { verificationInput, verificationPlan } from './plan';
import { selectedReportProblems } from './report-proof';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const policy = readFileSync(join(root, 'qa/blast-policy.json'), 'utf8');
const recipe = { id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts', routes: ['/read'], cases: ['J1 example'], steps: ['1 screen'], caseSteps: { 'J1 example': ['1 screen'] } };
const mapYaml = JSON.stringify({ journeys: [recipe] });

const sandbox = (run: (dir: string, git: (...args: string[]) => string, write: (p: string, t: string) => void) => void) => {
  const work = join(root, 'qa/runs');
  mkdirSync(work, { recursive: true });
  const dir = mkdtempSync(join(work, 't181-reach-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T181', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  const write = (p: string, t: string) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), t); };
  try { git('init', '-q', '-b', 'main'); run(dir, git, write); } finally { rmSync(dir, { recursive: true, force: true }); }
};

const omittedMutateReport = (input: ReturnType<typeof verificationInput>) => {
  const plan = verificationPlan(input);
  const steps = plan.steps.map((s) => ({
    ...s,
    command: s.name === 'mutate' ? 'npm run -s mutate' : s.command,
    status: (s.name === 'mutate' ? 'skip' : 'pass') as 'pass' | 'skip',
    durationMs: 1,
    output: '',
  }));
  return buildReport({
    sha: input.blast.candidate, dirty: false, startedAt: '2026-12-31T00:00:00Z',
    steps, base: input.blast.base, level: input.blast.level,
    journeys: [{ ...exampleJourney, durationMs: 1 }],
  }, ['mutate']);
};

const assertFullMutate = (input: ReturnType<typeof verificationInput>) => {
  expect(input.blast.level).toBe('Large');
  expect(input.blast.full).toBe(true);
  expect(input.mutations).toEqual(ALL_LOCAL_MUTATION_SETS);
  expect(verificationPlan(input).steps.find((s) => s.name === 'mutate')?.command).toBe('npm run -s mutate');
  const problems = selectedReportProblems(omittedMutateReport(input), { input, readArtifact: () => pngFixture });
  expect(problems.join()).toMatch(/mutate/);
};

const checkWebReachFailure = (dir: string, git: (...args: string[]) => string, write: (p: string, t: string) => void) => {
  write('qa/blast-policy.json', policy);
  write('qa/feature-map.yaml', mapYaml);
  write('web/src/App.tsx', "import { Read } from './pages/Read'; const PAGES = { '/read': Read };");
  write('web/src/pages/Read.tsx', "export { View as Read } from '../missing';");
  git('add', '.'); git('commit', '-qm', 'base with unresolved web import');
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
  // Candidate edits Read.tsx to valid code: checkWebImports passes, webReach returns { error } on base.
  git('checkout', '-qb', 'feat/fix-read');
  write('web/src/pages/Read.tsx', 'export const Read = () => null;');
  git('add', '.'); git('commit', '-qm', 'fix read import');
  const viaReachError = verificationInput(dir);
  write('web/src/pages/Read.tsx', "export { View as Read } from '../still-missing';");
  git('add', '.'); git('commit', '-qm', 'break read import');
  return { viaReachError, viaBrokenImport: verificationInput(dir) };
};

it('runs every mutation set locally when webReach fails on a changed web file', { meta: { guards: ['R422.14'] } }, () => {
  sandbox((dir, git, write) => {
    const { viaReachError, viaBrokenImport } = checkWebReachFailure(dir, git, write);
    expect(viaReachError.blast.paths).toEqual(['web/src/pages/Read.tsx']);
    assertFullMutate(viaReachError);
    assertFullMutate(viaBrokenImport);
  });
});
