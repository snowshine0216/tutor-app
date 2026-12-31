import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { buildReport, renderMarkdown } from '../report';
import { judge } from '../evidence';
import { prepareGradeContext } from '../grade-context';
import { hostedReportProblems } from '../hosted-report';
import { judgeMerge } from '../merge';
import { exampleJourney, exampleProof, exampleSources, pngFixture } from '../grade-fixture';
import { classifyGit } from './git';
import { ALL_LOCAL_MUTATION_SETS, localMutateCommands, parcel, selectedLocalMutations, selectedMutations } from './mutations';
import { verificationInput, verificationPlan, type VerificationInput } from './plan';
import { selectedReportProblems } from './report-proof';
import { planVerification } from './selection';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const sha = 'a'.repeat(40);
const base = 'b'.repeat(40);
const fixtureKeys = ['R1.1'];
const recipe = { id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts', routes: ['/read'], cases: ['J1 example'], steps: ['1 screen'], caseSteps: { 'J1 example': ['1 screen'] } };
const inputOf = (level: 'Small' | 'Medium' | 'Large', paths: string[], mutations: string[], full = false): VerificationInput => ({
  recipes: [recipe], mutations,
  blast: { level, candidate: sha, base, paths, journeys: [], reasons: ['fixture'], ...(full ? { full: true } : {}) },
});
const reportOf = (input: VerificationInput, opts: { hosted?: boolean; mutateCmd?: string; mutateStatus?: 'pass' | 'skip'; full?: boolean } = {}) => {
  const plan = planVerification(input.blast, input.recipes, input.mutations);
  const steps = plan.steps.map(s => {
    const isMut = s.name === 'mutate';
    const skip = s.omitted || (opts.hosted && isMut);
    return { ...s, command: isMut && opts.mutateCmd !== undefined ? opts.mutateCmd : s.command,
      status: (isMut && opts.mutateStatus ? opts.mutateStatus : skip ? 'skip' : 'pass') as 'pass' | 'skip', durationMs: 1, output: s.omitted ?? '' };
  });
  return buildReport({ sha, dirty: false, startedAt: '2026-12-31T00:00:00Z', steps, base,
    level: input.blast.level, ...(opts.full ? { full: true } : {}),
    journeys: input.blast.level === 'Small' ? [] : [{ ...exampleJourney, durationMs: 1 }],
  }, plan.steps.filter(s => s.omitted).map(s => s.name));
};
const makePr = (mutateConclusion: string | null) => ({
  number: 99, state: 'OPEN', baseRefName: 'main', headRefOid: sha, isDraft: false, mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN', checks: [], files: [{ path: 'deploy/start.sh', additions: 1, deletions: 0 }],
  hosted: { path: '.github/workflows/verify.yml', head_sha: sha, event: 'pull_request', status: 'completed', conclusion: 'success',
    pull_requests: [{ number: 99 }],
    jobs: [{ name: 'verify-tutor', conclusion: 'success' }, ...(mutateConclusion === null ? [] : [{ name: 'mutate-tutor', conclusion: mutateConclusion }]),
      { name: 'grade-tutor', conclusion: 'success' }, { name: 'approve-tutor', conclusion: 'success' }],
  },
});
const sandbox = (run: (dir: string, git: (...args: string[]) => string, write: (p: string, t: string) => void) => void) => {
  const work = join(root, 'qa/runs');
  mkdirSync(work, { recursive: true });
  const dir = mkdtempSync(join(work, 't181-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T181', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  const write = (p: string, t: string) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), t); };
  try { git('init', '-q', '-b', 'main'); run(dir, git, write); } finally { rmSync(dir, { recursive: true, force: true }); }
};
const policy = readFileSync(join(root, 'qa/blast-policy.json'), 'utf8');
const mapYaml = JSON.stringify({ journeys: [recipe] });
const fixtureEvidence = { task: 'T999', acs: [{ id: 'C1', kind: 'unit' as const, text: 'works', evidence: ['test: qa/src/example.test.ts :: detects defect'] }] };
const fixtureTests = [{ file: 'qa/src/example.test.ts', name: 'detects defect', status: 'passed', guards: fixtureKeys }];
const checkReaders = (input: VerificationInput) => {
  const proof = { input, readArtifact: () => pngFixture };
  const [good, omitted] = [reportOf(input), reportOf(input, { mutateStatus: 'skip' })];
  const wrongCmd = reportOf(input, { mutateCmd: 'npm run -s mutate:selected -- shared/src/verify.ts' });
  const judgeRep = (rep: ReturnType<typeof reportOf>) => judge({
    accepted: ['C1:unit'], file: fixtureEvidence, headSha: sha, treeClean: true, report: rep, tests: fixtureTests,
    taskPaths: [], taskLines: [], changedSince: () => [], todo: { found: true, kinds: ['unit'] }, read: () => '', verification: proof,
  });
  const gradeRep = (rep: ReturnType<typeof reportOf>) => prepareGradeContext({
    task: 'T999', candidate: sha, builderId: 'b', runId: 'r', policyDigest: 'c'.repeat(64), sources: exampleSources(),
    evidenceBytes: JSON.stringify(fixtureEvidence), reportBytes: JSON.stringify(rep), testsBytes: JSON.stringify(fixtureTests),
    readArtifact: p => exampleProof(sha).get(p) ?? Buffer.from('x'), verification: proof,
  });
  return { proof, good, omitted, wrongCmd, judgeRep, gradeRep };
};
const checkLargeOmission = (input: VerificationInput) => {
  const plan = verificationPlan(input);
  expect(plan.steps.find(s => s.name === 'mutate')?.omitted).toMatch(/GitHub runs every mutation set before the merge/);
  expect(plan.selection.hostedMutations).toEqual(ALL_LOCAL_MUTATION_SETS);
  const proof = { input, readArtifact: () => pngFixture };
  const local = reportOf(input);
  expect([local.ok, local.steps.find(s => s.name === 'mutate')?.status]).toEqual([true, 'skip']);
  expect(selectedReportProblems(local, proof)).toEqual([]);
  expect(selectedReportProblems(reportOf(input, { mutateStatus: 'pass' }), proof).join()).toMatch(/mutate/);
  expect(renderMarkdown({ ...local, selection: plan.selection })).toContain('GitHub runs every mutation set before the merge');
  const touched = inputOf('Large', ['qa/src/evidence.ts'], ['qa/src/evidence.ts']);
  const md = renderMarkdown({ ...reportOf(touched), selection: verificationPlan(touched).selection });
  expect(md).toContain('Mutated locally · qa/src/evidence.ts');
  expect(md).toContain('GitHub runs every mutation set before the merge');
  expect(hostedReportProblems(reportOf(input, { hosted: true }), sha, proof)).toEqual([]);
  expect(selectedReportProblems(reportOf(inputOf('Large', ['deploy/start.sh'], [...ALL_LOCAL_MUTATION_SETS], true), { full: true }), proof)).toEqual([]);
};
const checkFullRules = (dir: string, git: (...args: string[]) => string, write: (p: string, t: string) => void) => {
  write('qa/blast-policy.json', policy);
  write('qa/feature-map.yaml', mapYaml);
  git('add', '.'); git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
  const onMain = verificationInput(dir, { working: true }).mutations;
  git('checkout', '-qb', 'feat/unlisted');
  write('new-unlisted/note.txt', 'hello\n');
  git('add', '.'); git('commit', '-qm', 'unlisted file');
  const unlisted = verificationInput(dir);
  const forced = verificationInput(dir, { full: true });
  const forcedCmd = planVerification(forced.blast, forced.recipes, forced.mutations).steps.find(s => s.name === 'mutate')?.command;
  const failed = classifyGit(dir, { base: 'no-such-ref' });
  return { onMain, unlisted: [unlisted.blast.level, unlisted.mutations], forced: forced.mutations, forcedCmd,
    failedFull: failed.full, failedSel: selectedLocalMutations(failed.level, failed.paths, { full: !!failed.full }) };
};

it('selects only touched mutated files and their own tests locally at Medium and Large', { meta: { guards: ['R422.1'] } }, () => {
  const opts = { full: false };
  expect(selectedLocalMutations('Small', ['shared/src/verify.ts'], opts)).toEqual([]);
  expect(selectedLocalMutations('Medium', ['shared/src/verify.ts'], opts)).toEqual(['shared/src/verify.ts']);
  expect(selectedLocalMutations('Large', ['qa/src/evidence.ts', 'shared/src/verify.ts'], opts)).toEqual(['qa/src/evidence.ts', 'shared/src/verify.ts']);
  expect(selectedLocalMutations('Medium', ['backend/src/brain/reviewer-parse.test.js'], opts)).toEqual([]);
  expect(selectedLocalMutations('Large', ['shared/src/other.test.ts'], opts)).toEqual([]);
  expect(selectedLocalMutations('Medium', ['shared/src/verify.test.mts'], opts)).toEqual(['shared/src/verify.ts']);
  expect(selectedLocalMutations('Large', ['backend/src/brain/parse.test.js'], opts)).toEqual(['backend/src/brain/parse.ts']);
  expect(selectedLocalMutations('Medium', ['backend/src/brain/worksheet-summary.ts'], opts)).toEqual(['reading']);
  expect(selectedLocalMutations('Large', ['qa/stryker.config.json', 'shared/stryker.config.json', 'backend/stryker.config.json',
    'qa/vitest.mutation.config.ts', 'package-lock.json', 'qa/src/mutation-parts.ts'], opts)).toEqual([]);
});

it('drops deleted and moved-away files from local mutation while keeping stable order and surviving targets', { meta: { guards: ['R422.2'] } }, () => {
  const opts = { full: false, deletedPaths: ['qa/src/evidence.ts', 'shared/src/choice.test.ts'] };
  expect(selectedLocalMutations('Large', ['shared/src/verify.ts', 'qa/src/evidence.ts', 'shared/src/choice.test.ts',
    'backend/src/brain/worksheet-summary.ts'], opts)).toEqual(['reading', 'shared/src/choice.ts', 'shared/src/verify.ts']);
  expect(selectedLocalMutations('Large', ['qa/src/paths.ts', 'backend/src/brain/parse.ts', 'shared/src/verify.ts'], { full: false }))
    .toEqual(['reading', 'backend/src/brain/parse.ts', 'qa/src/paths.ts', 'shared/src/verify.ts']);
});

it('groups local mutate commands by config, keeps shared break threshold, and rejects invalid arguments', { meta: { guards: ['R422.3'] } }, () => {
  expect(localMutateCommands(['reading', 'qa/src/evidence.ts', 'shared/src/verify.ts', 'qa/src/paths.ts'])).toEqual([
    { cmd: 'npm', args: ['run', '-s', 'mutate:reading'] },
    { cmd: 'node_modules/.bin/stryker', args: ['run', 'shared/stryker.config.json', '--mutate', 'shared/src/verify.ts'] },
    { cmd: 'node_modules/.bin/stryker', args: ['run', 'qa/stryker.config.json', '--mutate', 'qa/src/evidence.ts,qa/src/paths.ts'] },
  ]);
  expect(JSON.parse(readFileSync(join(root, 'shared/stryker.config.json'), 'utf8')).thresholds.break).toBe(85);
  expect(() => localMutateCommands([])).toThrow();
  expect(() => localMutateCommands(['docs/guide.md'])).toThrow();
  expect(() => localMutateCommands(['qa/src/evidence.ts;rm -rf /'])).toThrow();
  const [cli, tsx] = [fileURLToPath(new URL('./mutate-cli.ts', import.meta.url)), join(root, 'node_modules/.bin/tsx')];
  for (const args of [[], ['not-listed.ts'], ['qa/src/evidence.ts$(id)']]) {
    expect(spawnSync(tsx, [cli, ...args], { cwd: root, encoding: 'utf8' }).status).not.toBe(0);
  }
});

it('keeps hosted set selection unchanged across all five mutate-part jobs', { meta: { guards: ['R422.4'] } }, () => {
  expect(selectedMutations('Small', ['shared/src/verify.ts'])).toEqual([]);
  expect(selectedMutations('Medium', ['backend/src/brain/reviewer-parse.test.js'])).toEqual(['backend']);
  expect(selectedMutations('Medium', ['shared/src/other.test.ts'])).toEqual(['shared']);
  const large = selectedMutations('Large', ['deploy/start.sh']);
  expect(large).toEqual(ALL_LOCAL_MUTATION_SETS);
  expect(['rest', 'qa-1', 'qa-2', 'qa-3', 'qa-4'].flatMap(p => parcel(p, large))).toEqual(large);
});

it('refuses a Large PR in merge:safe without a successful mutate-tutor job even when no mutants ran locally', { meta: { guards: ['R422.5'] } }, () => {
  const input = inputOf('Large', ['deploy/start.sh'], []);
  const report = reportOf(input);
  expect(report.skipped).toContain('mutate');
  expect(report.ok).toBe(true);
  const res = judgeMerge({ pr: makePr('failure'), headSha: sha, treeClean: true, report, tasks: [], verification: { input, readArtifact: () => pngFixture } });
  expect(res.ok).toBe(false);
  expect(res.reasons.join()).toContain('mutate-tutor');
});

it('refuses reports that omit a touched file or run the wrong command in every reader', { meta: { guards: ['R422.6'] } }, () => {
  const input = inputOf('Large', ['qa/src/evidence.ts'], ['qa/src/evidence.ts']);
  const { proof, good, omitted, wrongCmd, judgeRep, gradeRep } = checkReaders(input);
  expect(selectedReportProblems(good, proof)).toEqual([]);
  expect(selectedReportProblems(omitted, proof).join()).toMatch(/mutate/);
  expect(selectedReportProblems(wrongCmd, proof).join()).toMatch(/mutate/);
  expect([judgeRep(good).ok, judgeRep(omitted).ok, judgeRep(wrongCmd).ok]).toEqual([true, false, false]);
  expect(() => gradeRep(good)).not.toThrow();
  expect(() => gradeRep(omitted)).toThrow(/mutate/);
  expect(() => gradeRep(wrongCmd)).toThrow(/mutate/);
  expect(hostedReportProblems(reportOf(input, { hosted: true }), sha, proof)).toEqual([]);
  expect(hostedReportProblems(reportOf(input, { hosted: true, mutateCmd: 'true' }), sha, proof).join()).toMatch(/mutate/);
  expect(judgeMerge({ pr: makePr('success'), headSha: sha, treeClean: true, report: wrongCmd, tasks: [], verification: proof }).reasons.join()).toMatch(/mutate/);
});

it('omits mutate on Large with no touched file, states GitHub runs every set, and passes hosted report check', { meta: { guards: ['R422.7'] } }, () => {
  checkLargeOmission(inputOf('Large', ['deploy/start.sh'], []));
});

it('runs every mutation set locally on --full, main, and failed classification, but not on an unlisted path', { meta: { guards: ['R422.8'] } }, () => {
  sandbox((dir, git, write) => {
    const r = checkFullRules(dir, git, write);
    expect(r.onMain).toEqual(ALL_LOCAL_MUTATION_SETS);
    expect(r.unlisted).toEqual(['Large', []]);
    expect(r.forced).toEqual(ALL_LOCAL_MUTATION_SETS);
    expect(r.forcedCmd).toBe('npm run -s mutate');
    expect([r.failedFull, r.failedSel]).toEqual([true, ALL_LOCAL_MUTATION_SETS]);
  });
});
