import { describe, expect, it } from 'vitest';
import { buildCheckEnvelopes, type CheckClass, type Obligation, type TutorRunInput, type TutorTestRow } from './check-evidence';
import { SHA, validateRunEvidence, validRun } from './check-fixture';

const INVALID = ['parseGrade rejects a reply whose items is not a list', 'extractJson throws on truncated JSON'];
const obligations: Obligation[] = [
  { id: 'brain.parse.invalid', rule: 'boundary.validity', class: 'unit', capability: 'brain.parse', assertions: INVALID },
  { id: 'voice.recovery.browser', rule: 'behavior.proof', class: 'browser', assertions: ['J18 talk stall: recovers cleanly'] },
];

describe('named obligation assertions', () => {
  const cited = (status = 'passed'): TutorTestRow[] =>
    INVALID.map((name) => ({ file: 'backend/src/brain/parse.test.ts', name, status }));
  const withTests = (extra: TutorTestRow[]): TutorRunInput => ({ ...validRun(), tests: [...validRun().tests, ...extra] });
  const verdictFor = (run: TutorRunInput) => {
    const required: CheckClass[] = ['unit', 'browser'];
    return validateRunEvidence({
      candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: required,
      envelopes: buildCheckEnvelopes(run, required), obligations,
    });
  };

  it('passes when every cited assertion ran once and passed', () => {
    const verdict = verdictFor(withTests(cited()));
    expect(verdict.problems).toEqual([]);
    expect(verdict.ok).toBe(true);
    expect(verdict.obligationsChecked).toEqual(['brain.parse.invalid', 'voice.recovery.browser']);
  });

  it('rejects a run where one cited assertion never ran, naming the obligation', { meta: { guards: ['R156.1'] } }, () => {
    const verdict = verdictFor(withTests(cited().slice(0, 1)));
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(/brain\.parse\.invalid.*missing.*extractJson throws on truncated JSON/);
  });

  it('rejects a skipped or failed cited assertion', () => {
    expect(verdictFor(withTests(cited('skipped'))).problems.join('\n')).toMatch(/brain\.parse\.invalid.*skipped/);
    expect(verdictFor(withTests(cited('failed'))).problems.join('\n')).toMatch(/brain\.parse\.invalid.*failed/);
  });

  it('rejects a cited name that appears twice as ambiguous', () => {
    const verdict = verdictFor(withTests([...cited(), cited()[0]!]));
    expect(verdict.problems.join('\n')).toMatch(/brain\.parse\.invalid.*ambiguous duplicate.*parseGrade rejects/);
  });

  it('satisfies a browser obligation only with a passed journey title', () => {
    const run = withTests(cited());
    const noJourney = { ...run, report: { ...run.report, journeys: [{ title: 'J1 other', status: 'passed' }] } };
    expect(verdictFor(noJourney).problems.join('\n')).toMatch(/voice\.recovery\.browser.*missing/);
    const failed = { ...run, report: { ...run.report, journeys: [{ title: 'J18 talk stall: recovers cleanly', status: 'failed' }] } };
    expect(verdictFor(failed).problems.join('\n')).toMatch(/voice\.recovery\.browser.*failed/);
  });
});

describe('obligations without assertions', () => {
  const rules: Obligation[] = [
    { id: 'voice-relay-model', rule: 'model.scope', class: 'model' },
    { id: 'voice-relay-model', rule: 'model.freshness', class: 'model' },
    { id: 'x', rule: 'mystery.rule', class: 'unit' },
  ];
  const run = (extra = {}) => validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: [], envelopes: [], obligations: rules, ...extra });

  it('carries receipt problems and obligation-less rules as UNPROVEN or INCOMPLETE', { meta: { guards: ['R161.1'] } }, () => {
    const text = run().unproven.join('\n');
    expect(run().state).toBe('UNPROVEN');
    expect(text).toMatch(/voice-relay-model \(model\.scope\)/);
    expect(text).toMatch(/voice-relay-model \(model\.freshness\)/);
    expect(text).toMatch(/x \(mystery\.rule\)/);
    expect(run({ freshness: [] }).unproven.join('\n')).not.toMatch(/model\.freshness/);
    expect(run({ freshness: ['drift'] }).state).toBe('INCOMPLETE');
    const stale = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: [], envelopes: [], receiptProblems: ['receipt.json is missing'] });
    expect([stale.state, stale.unproven]).toEqual(['UNPROVEN', ['receipt.json is missing']]);
  });
});
