import { describe, expect, it } from 'vitest';
import { buildCheckEnvelopes, validateRunEvidence, type CheckClass, type CheckEnvelope, type TutorRunInput } from './check-evidence';

const SHA = '26287e628a8b9004fee9a9e349a641de2903cd45';
const OTHER_SHA = '1111111111111111111111111111111111111111';

const validRun = (): TutorRunInput => ({
  task: 'T200',
  runId: 'run-1',
  commit: SHA,
  report: {
    sha: SHA,
    dirty: false,
    ok: true,
    steps: [
      { name: 'checks', status: 'pass' },
      { name: 'typecheck', status: 'pass' },
      { name: 'offline', status: 'pass' },
      { name: 'mutate', status: 'pass' },
    ],
    journeys: [
      { title: 'J18 talk stall: recovers cleanly', status: 'passed', steps: [{ name: '1 photo-chat', path: 'e2e/1.png' }] },
    ],
  },
  tests: [
    { file: 'backend/src/brain/parse.test.ts', name: 'parseGrade accepts a good reply', status: 'passed' },
    { file: 'shared/src/phase2-properties.test.ts', name: 'B15 seeded calculator overrides incorrect model verdicts', status: 'passed' },
    { file: 'backend/src/voice/relay-model.test.ts', name: 'B18 all 137257 bounded voice traces pass', status: 'passed' },
    { file: 'backend/src/voice/incident-path.test.ts', name: 'executes every registered voice fixture', status: 'passed' },
  ],
  corrections: { rows: 10, problems: [] },
});

describe('buildCheckEnvelopes and validateRunEvidence', () => {
  it('builds valid trust-loop/check-v1 envelopes and passes validation for a clean run', () => {
    const required: CheckClass[] = ['unit', 'static', 'integration', 'property', 'model', 'mutation', 'replay', 'browser'];
    const envelopes = buildCheckEnvelopes(validRun(), required);
    for (const env of envelopes) {
      expect(env.schema).toBe('trust-loop/check-v1');
      expect(env.id).toBe(env.type);
      expect(env.commit).toBe(SHA);
      expect(env.status).toBe('PASS');
    }
    const verdict = validateRunEvidence({
      candidateSha: SHA,
      runSha: SHA,
      dirty: false,
      requiredClasses: required,
      envelopes,
    });
    expect(verdict.ok).toBe(true);
    expect(verdict.problems).toEqual([]);
    expect(verdict.missing).toEqual([]);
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
    const run: TutorRunInput = {
      ...base,
      tests: [...base.tests, { file: 'backend/src/brain/parse.test.ts', name: 'skipped parser case', status: 'skipped' }],
    };
    const envelopes = buildCheckEnvelopes(run, ['unit']);
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['unit'], envelopes });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(' ')).toMatch(/skipped/i);
  });

  it('rejects duplicate assertion names', () => {
    const base = validRun();
    const run: TutorRunInput = { ...base, tests: [...base.tests, { ...base.tests[0]! }] };
    const envelopes = buildCheckEnvelopes(run, ['unit']);
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['unit'], envelopes });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(' ')).toMatch(/duplicate assertion/i);
  });

  it('rejects a missing required check class', () => {
    const envelopes = buildCheckEnvelopes(validRun(), ['unit', 'static']);
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['unit', 'static', 'fuzz'], envelopes });
    expect(verdict.ok).toBe(false);
    expect(verdict.missing).toEqual(['fuzz']);
    expect(verdict.problems.join(' ')).toMatch(/missing.*fuzz/i);
  });

  it('rejects swapped property evidence presented as fuzz', () => {
    const [prop] = buildCheckEnvelopes(validRun(), ['property']);
    const swapped: CheckEnvelope = { ...prop!, id: 'fuzz', type: 'property' };
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['fuzz'], envelopes: [swapped] });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(' ')).toMatch(/mismatch|missing.*fuzz/i);
  });

  it('rejects a stale commit SHA', () => {
    const envelopes = buildCheckEnvelopes(validRun(), ['unit']);
    const verdict = validateRunEvidence({ candidateSha: OTHER_SHA, runSha: SHA, dirty: false, requiredClasses: ['unit'], envelopes });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(' ')).toMatch(/stale/i);
  });

  it('rejects a dirty run', () => {
    const envelopes = buildCheckEnvelopes(validRun(), ['unit']);
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: true, requiredClasses: ['unit'], envelopes });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(' ')).toMatch(/dirty/i);
  });
});
