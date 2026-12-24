import { describe, expect, it } from 'vitest';
import { nativeProblems } from './check-steps';
import { judge } from './evidence';
import { judgeMerge, type MergeInput } from './merge';
import { buildReport, exitCode } from './report';
import { MUTATE_ELSEWHERE_REASON, stepSkipReason, VERIFY_STEPS } from './steps';

describe('VERIFY_STEPS', () => {
  it('T48: runs the journeys, after the build they drive', () => {
    const names = VERIFY_STEPS.map((s) => s.name);
    expect(names).toContain('e2e');
    expect(names.indexOf('e2e')).toBeGreaterThan(names.indexOf('build'));
  });

  it('T55c: mutation testing runs inside verify, after the tests it grades (parent 2026-12-12)', () => {
    const names = VERIFY_STEPS.map((s) => s.name);
    expect(names).toContain('mutate');
    expect(names.indexOf('mutate')).toBeGreaterThan(names.indexOf('test'));
    expect(VERIFY_STEPS.find((s) => s.name === 'mutate')?.command).toBe('npm run -s mutate');
  });

  it('T57 (C4 review): runs in the documented order, so mutate (minutes) goes before the build and the journeys', () => {
    expect(VERIFY_STEPS.map((s) => s.name)).toEqual(['checks', 'typecheck', 'test', 'offline', 'mutate', 'build', 'e2e']);
  });
});

const skippedMutate = () => {
  const steps = VERIFY_STEPS.map((s) => ({
    ...s, status: s.name === 'mutate' ? 'skip' as const : 'pass' as const, durationMs: 1, output: s.name === 'mutate' ? MUTATE_ELSEWHERE_REASON : '',
  }));
  return { steps, report: buildReport({ sha: 'abc123', dirty: false, startedAt: '2026-12-24T00:00:00.000Z', steps }) };
};

const sampleMerge = (report: ReturnType<typeof buildReport>): MergeInput => ({
  pr: {
    number: 1, state: 'OPEN', baseRefName: 'main', headRefOid: 'abc123', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
    hosted: {
      path: '.github/workflows/verify.yml', head_sha: 'abc123', event: 'pull_request', status: 'completed', conclusion: 'success',
      pull_requests: [{ number: 1 }], jobs: ['verify-tutor', 'mutate-tutor', 'grade-tutor', 'approve-tutor'].map((name) => ({ name, conclusion: 'success' })),
    },
    checks: [], files: [{ path: 'web/src/a.ts', additions: 1, deletions: 0 }],
  },
  headSha: 'abc123', treeClean: true, report, tasks: [{ task: 'T99', ok: true, problems: [], forParent: [], signed: [] }],
});

describe('T119: QA_MUTATE_ELSEWHERE skips only mutate', () => {
  it('skips only mutate when QA_MUTATE_ELSEWHERE=1 and preserves QA_SEED_STEP', { meta: { guards: ['R275.5'] } }, () => {
    const env = { QA_MUTATE_ELSEWHERE: '1' };
    const others = VERIFY_STEPS.map((s) => s.name).filter((n) => n !== 'mutate');
    expect(stepSkipReason('mutate', [], env)).toBe(MUTATE_ELSEWHERE_REASON);
    expect(MUTATE_ELSEWHERE_REASON).toMatch(/mutate-part|mutate-tutor/);
    others.forEach((name) => expect(stepSkipReason(name, [], env)).toBeUndefined());
    ['0', 'true', '', undefined].forEach((val) => expect(stepSkipReason('mutate', [], { QA_MUTATE_ELSEWHERE: val })).toBeUndefined());
    const afterSeed = [{ name: 'test', status: 'fail' }];
    expect(stepSkipReason('build', afterSeed, { QA_SEED_STEP: 'test', QA_MUTATE_ELSEWHERE: '1' })).toBe('Seed failure already observed');
    expect(stepSkipReason('build', [{ name: 'test', status: 'pass' }], { QA_SEED_STEP: 'test' })).toBeUndefined();
  });

  it('marks the report failed with skipped mutate and is refused by verify:done, merge:safe and checks:verify', { meta: { guards: ['R275.6'] } }, () => {
    const { steps, report } = skippedMutate();
    expect([report.ok, report.failed, report.skipped, exitCode(report)]).toEqual([false, [], ['mutate'], 1]);
    const verdict = judge({
      accepted: ['AC1:unit'], file: { task: 'T99', acs: [{ id: 'AC1', text: 'x', kind: 'unit', evidence: ['test: a :: b'] }] },
      headSha: 'abc123', treeClean: true, report, tests: [{ file: 'a', name: 'b', status: 'passed' }],
      taskPaths: [], taskLines: [], changedSince: () => [], todo: { found: true, kinds: ['unit'] }, read: () => '',
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems).toContain('the verify report did not pass');
    expect(judgeMerge(sampleMerge(report)).reasons).toContain('npm run verify did not pass');
    const native = nativeProblems({ ok: report.ok, steps, correctionsPresent: true, checks: [], journeys: [], tests: [] });
    expect(native).toContain('native step "mutate" is skip');
  });
});
