import { expect, it } from 'vitest';
import { buildReport } from '../report';
import { hostedReportProblems } from '../hosted-report';
import { judge } from '../evidence';
import { prepareGradeContext } from '../grade-context';
import { judgeMerge } from '../merge';
import { exampleJourney, exampleProof, pngFixture, exampleSources } from '../grade-fixture';
import { reportFailures, selectedReportProblems } from './report-proof';
import { ALL_LOCAL_MUTATION_SETS } from './mutations';
import { planVerification } from './selection';
import type { VerificationInput } from './plan';

const sha = 'a'.repeat(40);
const base = 'b'.repeat(40);
const recipe = { id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts', routes: ['/read'], cases: ['J1 example'],
  steps: ['1 screen'], caseSteps: { 'J1 example': ['1 screen'] } };
const input = (level: 'Small' | 'Medium' | 'Large'): VerificationInput => ({
  recipes: [recipe], mutations: level === 'Small' ? [] : level === 'Large' ? [...ALL_LOCAL_MUTATION_SETS] : ['shared'],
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

const stepRow = (over: Record<string, unknown> = {}) => ({ name: 'test', command: 'npm test', status: 'fail', ...over });
const journeyRow = (over: Record<string, unknown> = {}) => ({ ...exampleJourney, durationMs: 1, status: 'failed', ...over });
const failingBase = (over: Record<string, unknown> = {}) => ({ ...report('Medium'), ok: false, failed: [], ...over });

const FAILURE_CASES = [
  ['steps only', { steps: [stepRow()] }, { steps: ['test'], journeys: [] }],
  ['failed only', { failed: ['e2e'] }, { steps: ['e2e'], journeys: [] }],
  ['both once', { steps: [stepRow()], failed: ['test', 'test'] }, { steps: ['test'], journeys: [] }],
  ['wrong types', { steps: 'bad', failed: [1, null], journeys: [null, { title: 1, status: 'failed' }, { title: 'J', status: 2 }] }, { steps: [], journeys: [] }],
  ['empty names', { steps: [stepRow({ name: '' }), null, 'x'], failed: [''], journeys: [journeyRow({ title: '' }), journeyRow({ status: '' })] }, { steps: [], journeys: [] }],
  ['timedOut and interrupted', { journeys: [journeyRow({ title: 'J1', status: 'timedOut' }), journeyRow({ title: 'J2', status: 'interrupted' }), journeyRow({ title: 'J1', status: 'timedOut' }), journeyRow({ title: 'J3', status: 'passed' })] }, { steps: [], journeys: [{ title: 'J1', status: 'timedOut' }, { title: 'J2', status: 'interrupted' }] }],
  ['missing arrays', {}, { steps: [], journeys: [] }],
  ['null', null, { steps: [], journeys: [] }],
  ['array', [], { steps: [], journeys: [] }],
  ['string', 'nope', { steps: [], journeys: [] }],
] as const;

it('extracts unchecked failed steps and journeys across table cases', { meta: { guards: ['R420.27'] } }, () => {
  for (const [label, inputReport, expected] of FAILURE_CASES) {
    expect(reportFailures(inputReport), label).toEqual(expected);
  }
});

const PROBLEM_CASES = [
  ['null', null, ['report.json is missing or not an object'], []],
  ['array', [], ['report.json is missing or not an object'], []],
  ['string', 'nope', ['report.json is missing or not an object'], []],
  ['steps only', failingBase({ steps: [stepRow()] }), ['failed step "test"'], []],
  ['failed only', failingBase({ failed: ['e2e'] }), ['failed step "e2e"'], []],
  ['both once', failingBase({ steps: [stepRow()], failed: ['test'] }), ['failed step "test"'], []],
  ['timedOut and interrupted', failingBase({ journeys: [journeyRow({ title: 'J1', status: 'timedOut' }), journeyRow({ title: 'J2', status: 'interrupted' })] }), ['failed journey "J1" (timedOut)', 'failed journey "J2" (interrupted)'], []],
  ['wrong failed type', failingBase({ failed: [123] }), [], ['missing or invalid failed.0:']],
  ['empty failed name', failingBase({ failed: [''] }), [], ['missing or invalid failed.0:']],
  ['empty step name', failingBase({ steps: [stepRow({ name: '' })] }), [], ['missing or invalid steps.0.name:', 'missing or invalid steps.0.status:']],
  ['empty journey title', failingBase({ journeys: [journeyRow({ title: '' })] }), [], ['missing or invalid journeys.0.title:', 'missing or invalid journeys.0.status:']],
  ['top missing field with failed step', { ...failingBase({ steps: [stepRow()], failed: ['test'] }), level: undefined }, ['failed step "test"'], ['missing or invalid level:']],
  ['nested missing command with failed step', failingBase({ steps: [{ name: 'test', status: 'fail' }] }), ['failed step "test"'], ['missing or invalid steps.0.command:']],
  ['nested missing steps with failed journey', failingBase({ journeys: [{ title: 'J1', status: 'failed' }] }), ['failed journey "J1" (failed)'], ['missing or invalid journeys.0.steps:']],
  ['missing arrays', { ...failingBase(), steps: undefined, failed: undefined, journeys: undefined }, [], ['missing or invalid failed:', 'missing or invalid steps:', 'missing or invalid journeys:']],
] as const;

it('reports both failures and invalid or missing fields across table cases', { meta: { guards: ['R420.28'] } }, () => {
  const proof = { input: input('Medium'), readArtifact: () => pngFixture };
  for (const [label, inputReport, exact, prefixes] of PROBLEM_CASES) {
    const problems = selectedReportProblems(inputReport, proof);
    if (!prefixes.length) { expect(problems, label).toEqual([...exact]); continue; }
    for (const line of exact) expect(problems, label).toContain(line);
    for (const prefix of prefixes) expect(problems.some((p) => p.startsWith(prefix)), `${label}: ${prefix}`).toBe(true);
  }
});
