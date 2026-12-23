import { describe, expect, it } from 'vitest';
import { buildCheckEnvelopes, formatEvidenceSummary, type CheckClass, type Obligation, type TutorRunInput } from './check-evidence';
import type { PolicyPlan } from './check-policy';
import { clean, SHA, validateRunEvidence, validRun } from './check-fixture';

const failingUnit = (): TutorRunInput => ({ ...validRun(), tests: [{ file: 'a.test.ts', name: 'broken', status: 'failed' }] });
const REQUIRED: CheckClass[] = ['unit', 'static'];

describe('class lists are separate: launched, completed, failed, unproven', () => {
  it('keeps a failed class out of completed and lists it as failed', { meta: { guards: ['R167.1'] } }, () => {
    const verdict = clean(REQUIRED, {}, failingUnit());
    expect(verdict.launched).toEqual(['unit', 'static']);
    expect(verdict.completed).toEqual(['static']);
    expect(verdict.failed).toEqual(['unit']);
    expect(verdict.unprovenClasses).toEqual([]);
  });

  it('completes nothing when the run is stale, dirty or its receipt does not verify', () => {
    const stale = clean(REQUIRED, { receiptProblems: ['receipt.json is missing'] });
    expect([stale.launched, stale.completed, stale.failed]).toEqual([REQUIRED, [], []]);
    expect(clean(REQUIRED, { dirty: true }).completed).toEqual([]);
    expect(clean(REQUIRED, { runSha: 'f'.repeat(40) }).completed).toEqual([]);
  });

  it('fails the class of a cited obligation that did not pass, not the others', () => {
    const cited: Obligation[] = [{ id: 'o', rule: 'behavior.proof', class: 'unit', assertions: ['never ran'] }];
    const verdict = clean(REQUIRED, {}, validRun(), cited);
    expect([verdict.completed, verdict.failed]).toEqual([['static'], ['unit']]);
  });

  it('lists a deep class without a witness as unproven, never launched or completed', () => {
    const verdict = clean(['unit', 'fuzz'], { demands: [{ capability: 'brain.parse', cls: 'fuzz', dirs: [] }] });
    expect([verdict.completed, verdict.unprovenClasses, verdict.failed]).toEqual([['unit'], ['fuzz'], []]);
  });

  it('is UNPROVEN when the working tree has uncommitted changes the run never tested', () => {
    const verdict = clean(REQUIRED, { uncommitted: [' M qa/example.ts'] }, validRun(), []);
    expect(verdict.state).toBe('UNPROVEN');
    expect(verdict.unproven.join('\n')).toMatch(/uncommitted change.*qa\/example\.ts/);
    expect(verdict.completed).toEqual([]);
  });
});

describe('formatEvidenceSummary', () => {
  const plan = (changedPaths: string[]): PolicyPlan => ({
    schema: 'trust-loop/plan-v1', changedPaths, changedCapabilities: [], impactedCapabilities: [], requiredClasses: [],
    stages: {}, obligations: [], gaps: [], commands: {}, ledger: null,
    identity: { base: 'origin/main', commit: SHA, worktree: false, cli: { version: '1', digest: 'd' } },
  });
  const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: [], envelopes: buildCheckEnvelopes(validRun(), []), receiptProblems: ['receipt.json is missing'] });

  it('states an empty diff explicitly and lists UNPROVEN entries separately from problems', () => {
    const text = formatEvidenceSummary(plan([]), verdict);
    expect(text).toMatch(/diff: EMPTY \(origin\/main vs candidate\)/);
    expect(text).toMatch(/evidence \(report-only\): UNPROVEN\nlaunched[\s\S]*unproven \(1\):\n {2}- receipt\.json is missing/);
    expect(text).not.toMatch(/problems \(/);
  });

  it('prints the four class lists and the witness file-binding limitation', () => {
    const text = formatEvidenceSummary(plan(['a.ts']), clean(['unit', 'property']));
    expect(text).toMatch(/diff: 1 changed path\(s\) against origin\/main/);
    expect(text).toMatch(/launched classes: unit, property\ncompleted classes: unit\nfailed classes: \(none\)\nunproven classes: property/);
    expect(text).toMatch(/limitation \(unproven\): deep witnesses are bound by full test name and test directory only/);
  });
});
