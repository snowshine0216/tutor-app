import { describe, expect, it } from 'vitest';
import { buildCheckEnvelopes, type CheckEnvelope, type TutorRunInput, type TutorTestRow } from './check-evidence';
import { clean, DEMANDS, OTHER_SHA, SHA, validateRunEvidence, validRun, WITNESSES } from './check-fixture';

const unitEnvelopes = (run: TutorRunInput) => buildCheckEnvelopes(run, ['unit']);
const unitVerdict = (run: TutorRunInput, extra = {}) => validateRunEvidence({
  candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['unit'], envelopes: unitEnvelopes(run), ...extra,
});

describe('validateRunEvidence over check-v1 envelopes', () => {
  it('builds valid trust-loop/check-v1 envelopes and passes validation for a clean run', () => {
    const required = ['unit', 'static', 'integration', 'model', 'mutation', 'replay', 'browser'] as const;
    const envelopes = buildCheckEnvelopes(validRun(), required, WITNESSES.slice(1));
    envelopes.forEach((env) => expect([env.schema, env.id, env.commit, env.status]).toEqual(['trust-loop/check-v1', env.type, SHA, 'PASS']));
    const verdict = clean(required, { demands: DEMANDS.slice(1) }, validRun(), WITNESSES.slice(1));
    expect(verdict.state).toBe('COMPLETE');
    expect(verdict.problems).toEqual([]);
    expect(verdict.unproven).toEqual([]);
    expect(verdict.completed).toEqual(required);
  });

  it('rejects empty assertions', () => {
    const envelopes: CheckEnvelope[] = [
      { schema: 'trust-loop/check-v1', task: 'T200', runId: 'run-1', commit: SHA, id: 'unit', type: 'unit', status: 'PASS', assertions: [] },
    ];
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['unit'], envelopes });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(' ')).toMatch(/empty assertions/i);
  });

  it('rejects skipped test rows', () => {
    const base = validRun();
    const skipped: TutorTestRow = { file: 'backend/src/brain/parse.test.ts', name: 'skipped parser case', status: 'skipped' };
    expect(unitVerdict({ ...base, tests: [...base.tests, skipped] }).problems.join(' ')).toMatch(/skipped/i);
  });

  it('reports an uncited duplicate test name as a warning without failing the verdict', { meta: { guards: ['R157.1'] } }, () => {
    const base = validRun();
    const name = 'judgeMerge: may the agent merge this PR without the parent? requires trusted workflow evidence even when the rollup is green or absent';
    const dup: TutorTestRow = { file: 'qa/src/merge.test.ts', name, status: 'passed' };
    const verdict = unitVerdict({ ...base, tests: [...base.tests, dup, { ...dup }] });
    expect(verdict.ok).toBe(true);
    expect(verdict.problems).toEqual([]);
    expect(verdict.warnings.join(' ')).toMatch(/duplicate assertion.*judgeMerge/i);
  });

  it('rejects a missing required check class', () => {
    const verdict = validateRunEvidence({
      candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['unit', 'static', 'fuzz'],
      envelopes: buildCheckEnvelopes(validRun(), ['unit', 'static']),
    });
    expect(verdict.state).toBe('UNPROVEN');
    expect(verdict.completed).toEqual(['unit', 'static']);
    expect(verdict.unproven.join(' ')).toMatch(/no named fuzz witness/i);
  });

  it('rejects swapped property evidence presented as fuzz', () => {
    const [prop] = buildCheckEnvelopes(validRun(), ['property'], WITNESSES);
    const swapped: CheckEnvelope = { ...prop!, id: 'fuzz', type: 'property' };
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['fuzz'], envelopes: [swapped] });
    expect(verdict.problems.join(' ')).toMatch(/mismatch|missing.*fuzz/i);
  });

  it('rejects a stale commit SHA and a dirty run', () => {
    const stale = validateRunEvidence({ candidateSha: OTHER_SHA, runSha: SHA, dirty: false, requiredClasses: ['unit'], envelopes: unitEnvelopes(validRun()) });
    expect(stale.problems.join(' ')).toMatch(/stale/i);
    expect(unitVerdict(validRun(), { dirty: true }).problems.join(' ')).toMatch(/dirty/i);
  });
});
