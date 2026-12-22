import { describe, expect, it } from 'vitest';
import { buildCheckEnvelopes, type CheckClass, type TutorRunInput } from './check-evidence';
import { fullSteps, SHA, validateRunEvidence, validRun } from './check-fixture';

const codexRun = (): TutorRunInput => ({
  ...validRun(),
  report: { ...validRun().report, ok: false, steps: [{ name: 'checks', status: 'pass' }, { name: 'test', status: 'fail' }] },
  tests: [{ file: 'backend/src/brain/parse.test.ts', name: 'parseGrade accepts a good reply', status: 'passed' }],
});

const verdictFor = (run: TutorRunInput, correctionsPresent = true, required: CheckClass[] = ['unit', 'static']) =>
  validateRunEvidence({
    candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: required,
    envelopes: buildCheckEnvelopes(run, required),
    native: { ok: run.report.ok, steps: run.report.steps, correctionsPresent, checks: run.checks, journeys: run.report.journeys ?? [], tests: run.tests },
  });

describe('native run integrity', () => {
  it('rejects a partially failed run: report.ok false, failed test step, no typecheck', { meta: { guards: ['R158.1'] } }, () => {
    const verdict = verdictFor(codexRun());
    const text = verdict.problems.join('\n');
    expect([verdict.ok, verdict.state]).toEqual([false, 'INCOMPLETE']);
    expect(text).toMatch(/report\.ok is false/);
    expect(text).toMatch(/native step "test" is fail/);
    expect(text).toMatch(/native step "typecheck" is missing/);
  });

  it('rejects a duplicated native step and a missing corrections.json', () => {
    const run = validRun();
    const dup = { ...run, report: { ...run.report, steps: [...run.report.steps, { name: 'test', status: 'pass' }] } };
    expect(verdictFor(dup).problems.join('\n')).toMatch(/native step "test" appears 2 times/);
    expect(verdictFor(run, false).problems.join('\n')).toMatch(/corrections\.json is missing/);
  });

  it('rejects a receipt with only checks, typecheck and test even though ok is true', { meta: { guards: ['R166.1'] } }, () => {
    const run = validRun();
    const three = { ...run, report: { ...run.report, steps: fullSteps().slice(0, 3) } };
    const verdict = verdictFor(three);
    expect(verdict.state).toBe('INCOMPLETE');
    expect(verdict.problems.join('\n')).toMatch(/"offline" is missing[\s\S]*"mutate" is missing[\s\S]*"build" is missing[\s\S]*"e2e" is missing/);
  });

  it('requires every full-run step whatever classes are selected, and passing', () => {
    const run = validRun();
    const skipped = { ...run, report: { ...run.report, steps: fullSteps().map((s) => (s.name === 'build' ? { ...s, status: 'skip' } : s)) } };
    expect(verdictFor(skipped, true, ['unit']).problems.join('\n')).toMatch(/native step "build" is skip/);
    expect(verdictFor(run, true, []).problems).toEqual([]);
    expect(verdictFor({ ...run, report: { ...run.report, steps: [] } }, true, []).problems.length).toBe(7);
  });

  it('reports an unknown extra step even when it passed, and any extra step that did not', () => {
    const run = validRun();
    const extra = (status: string) => ({ ...run, report: { ...run.report, steps: [...run.report.steps, { name: 'lint', status }] } });
    expect(verdictFor(extra('pass'), true, []).problems.join('\n')).toMatch(/unexpected native step "lint"/);
    expect(verdictFor(extra('fail'), true, []).problems.join('\n')).toMatch(/native step "lint" is fail/);
  });

  it('fails on a journey or a test that did not pass, whatever classes are selected', { meta: { guards: ['R174.2'] } }, () => {
    const run = validRun();
    const badJourney = { ...run, report: { ...run.report, journeys: [{ title: 'J1', status: 'failed' }] } };
    expect(verdictFor(badJourney, true, []).problems.join('\n')).toMatch(/native journey "J1" is failed/);
    const badTest = { ...run, tests: [...run.tests, { file: 'a.test.ts', name: 'broke', status: 'failed' }] };
    expect(verdictFor(badTest, true, []).problems.join('\n')).toMatch(/native test "broke" is failed \(a\.test\.ts\)/);
    expect(verdictFor({ ...run, tests: [...run.tests, { file: 'a.test.ts', name: 'later', status: 'skipped' }] }, true, []).problems).toEqual([]);
  });
});
