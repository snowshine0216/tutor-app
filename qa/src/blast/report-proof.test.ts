import { expect, it } from 'vitest';
import { buildReport } from '../report';
import { hostedReportProblems } from '../hosted-report';
import { judge } from '../evidence';
import { prepareGradeContext } from '../grade-context';
import { judgeMerge } from '../merge';
import { exampleJourney, exampleProof, pngFixture, exampleSources } from '../grade-fixture';
import { selectedReportProblems } from './report-proof';
import { planVerification } from './selection';
import type { VerificationInput } from './plan';

const sha = 'a'.repeat(40);
const base = 'b'.repeat(40);
const recipe = { id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts', routes: ['/read'], cases: ['J1 example'],
  steps: ['1 screen'], caseSteps: { 'J1 example': ['1 screen'] } };
const input = (level: 'Small' | 'Medium' | 'Large'): VerificationInput => ({
  recipes: [recipe], mutations: level === 'Small' ? [] : ['shared'],
  blast: { level, candidate: sha, base, paths: [], journeys: [], reasons: ['fixture'] },
});
const report = (level: 'Small' | 'Medium' | 'Large', hosted = false) => {
  const plan = planVerification(input(level).blast, [recipe], input(level).mutations);
  const steps = plan.steps.map(s => ({ ...s, status: s.omitted || (hosted && s.name === 'mutate') ? 'skip' as const : 'pass' as const,
    durationMs: 1, output: s.omitted ?? '' }));
  return buildReport({ sha, dirty: false, startedAt: '2026-12-27T00:00:00Z', steps, base, level,
    journeys: level === 'Small' ? [] : [{ ...exampleJourney, durationMs: 1 }] }, steps.filter(s => s.omitted).map(s => s.name));
};
const evidence = { task: 'T999', acs: [{ id: 'C1', kind: 'unit' as const, text: 'works', evidence: ['test: qa/src/example.test.ts :: detects defect'] }] };
const fixtureKeys = ['R1.1'];
const tests = [{ file: 'qa/src/example.test.ts', name: 'detects defect', status: 'passed', guards: fixtureKeys }];
const judgeWith = (level: 'Small' | 'Medium' | 'Large') => judge({
  accepted: ['C1:unit'], file: evidence, headSha: sha, treeClean: true, report: report(level), tests,
  taskPaths: [], taskLines: [], changedSince: () => [], todo: { found: true, kinds: ['unit'] }, read: () => '',
  verification: { input: input('Large'), readArtifact: () => pngFixture },
});
const gradeWith = (level: 'Small' | 'Medium' | 'Large') => prepareGradeContext({
  task: 'T999', candidate: sha, builderId: 'builder', runId: 'run', policyDigest: 'c'.repeat(64), sources: exampleSources(),
  evidenceBytes: JSON.stringify(evidence), reportBytes: JSON.stringify(report(level)), testsBytes: JSON.stringify(tests),
  readArtifact: path => exampleProof(sha).get(path) ?? Buffer.from('test'),
  verification: { input: input('Large'), readArtifact: () => pngFixture },
});

it('refuses to reuse a Small run as stronger proof in verify:done, grade, hosted reporting and merge:safe', { meta: { guards: ['R362.11'] } }, () => {
  expect(judgeWith('Small').problems.join()).toMatch(/level/);
  expect(judgeWith('Large').ok).toBe(true);
  expect(() => gradeWith('Small')).toThrow(/level/);
  expect(() => gradeWith('Large')).not.toThrow();
  expect(hostedReportProblems(report('Small', true), sha, { input: input('Large'), readArtifact: () => pngFixture }).join()).toMatch(/level/);
  expect(hostedReportProblems(report('Large', true), sha, { input: input('Large'), readArtifact: () => pngFixture })).toEqual([]);
  const faked = { ...report('Small'), level: 'Large' as const };
  expect(judgeMerge({ ...mergeInput, report: faked, verification: { input: input('Large'), readArtifact: () => pngFixture } }).reasons.join()).toMatch(/mutate|e2e/);
});

it('verifies journey cases, mutation commands and omissions against the recomputed plan', { meta: { guards: ['R362.12'] } }, () => {
  const proof = { input: input('Medium'), readArtifact: () => pngFixture };
  const good = report('Medium');
  expect(selectedReportProblems(good, proof)).toEqual([]);
  expect(selectedReportProblems({ ...good, base: 'wrong' }, proof).join()).toMatch(/base/);
  expect(selectedReportProblems({ ...good, journeys: [] }, proof).join()).toMatch(/Playwright cases/);
  expect(selectedReportProblems(good, { ...proof, readArtifact: () => undefined }).join()).toMatch(/screenshot/);
  const wrong = good.steps.map(s => s.name === 'mutate' ? { ...s, command: 'true' } : s);
  expect(selectedReportProblems({ ...good, steps: wrong }, proof).join()).toMatch(/mutate/);
  expect(selectedReportProblems({ ...good, steps: good.steps.filter(s => s.name !== 'test') }, proof).join()).toMatch(/test/);
});

const pr = { number: 7, state: 'OPEN', baseRefName: 'main', headRefOid: sha, isDraft: false, mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN', checks: [], files: [{ path: 'docs/guide.md', additions: 1, deletions: 0 }],
  hosted: { path: '.github/workflows/verify.yml', head_sha: sha, event: 'pull_request', status: 'completed', conclusion: 'success',
    pull_requests: [{ number: 7 }], jobs: ['verify-tutor', 'mutate-tutor', 'grade-tutor', 'approve-tutor'].map(name => ({ name, conclusion: 'success' })) },
};
const mergeInput = { pr, headSha: sha, treeClean: true, report: report('Small'), tasks: [] };

it('allows a clean proven Small PR without a named task and defers higher levels to the parent', { meta: { guards: ['R362.13'] } }, () => {
  const withPlan = (level: 'Small' | 'Medium' | 'Large') =>
    ({ ...mergeInput, report: report(level), verification: { input: input(level), readArtifact: () => pngFixture } });
  expect(judgeMerge(withPlan('Small'))).toEqual({ ok: true, reasons: [] });
  expect(judgeMerge(withPlan('Medium')).reasons.join()).toMatch(/Medium.*parent/);
  expect(judgeMerge(withPlan('Large')).reasons.join()).toMatch(/Large.*parent/);
  const bad = { ...pr, checks: [{ name: 'verify-tutor', state: 'FAILURE' }] };
  expect(judgeMerge({ ...withPlan('Small'), pr: bad }).ok).toBe(false);
});

it('accepts an elevated full run and requires exact hosted omissions for Small and Medium', { meta: { guards: ['R362.27'] } }, () => {
  const proof = (level: 'Small' | 'Medium') => ({ input: input(level), readArtifact: () => pngFixture });
  expect(selectedReportProblems(report('Large'), proof('Medium'))).toEqual([]);
  expect(selectedReportProblems(report('Small'), proof('Medium')).join()).toMatch(/level/);
  expect(selectedReportProblems(report('Small', true), proof('Small'), true)).toEqual([]);
  const medium = report('Medium', true);
  expect(selectedReportProblems(medium, proof('Medium'), true)).toEqual([]);
  expect(selectedReportProblems({ ...medium, skipped: ['mutate', 'mutate'] }, proof('Medium'), true)).toHaveLength(1);
  expect(selectedReportProblems({ ...medium, steps: [...medium.steps, medium.steps[0]] }, proof('Medium'), true)).toHaveLength(1);
});

it('refuses a report whose overall verdict contradicts its steps, hosted or local', { meta: { guards: ['R362.54'] } }, () => {
  const medium = { input: input('Medium'), readArtifact: () => pngFixture };
  const local = report('Medium');
  expect(selectedReportProblems({ ...local, ok: false }, medium).join()).toMatch(/verdict/);
  const hosted = report('Medium', true);
  expect(selectedReportProblems({ ...hosted, ok: !hosted.ok }, medium, true).join()).toMatch(/verdict/);
});

it('rejects reused screenshot paths even across distinct required cases', { meta: { guards: ['R362.59'] } }, () => {
  const second = { ...exampleJourney, title: 'J1 other', durationMs: 1, steps: [{ name: '2 screen', path: 'screen.png' }] };
  const recipes = [{ ...recipe, cases: [...recipe.cases, second.title], steps: [...recipe.steps, '2 screen'],
    caseSteps: { ...recipe.caseSteps, [second.title]: ['2 screen'] } }];
  const good = report('Large');
  const proof = { input: { ...input('Large'), recipes }, readArtifact: () => pngFixture };
  const repeated = { ...good, journeys: [...good.journeys!, second] };
  expect(selectedReportProblems(repeated, proof)).toContain('duplicate screenshot screen.png');
});
