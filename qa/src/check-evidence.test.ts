import { describe, expect, it } from 'vitest';
import type { PolicyPlan } from './check-policy';
import { buildCheckEnvelopes, validateRunEvidence as validateRaw, type CheckClass, type CheckEnvelope, formatEvidenceSummary, type EvidenceInput, type TutorRunInput, type TutorTestRow, type Obligation } from './check-evidence';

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
      { name: 'test', status: 'pass' },
      { name: 'offline', status: 'pass' },
      { name: 'mutate', status: 'pass' },
      { name: 'e2e', status: 'pass' },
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

const NATIVE = (): EvidenceInput['native'] => ({ ok: true, steps: validRun().report.steps, correctionsPresent: true });
// Defaults every native-evidence field so each test states only what it varies.
const validateRunEvidence = (i: Pick<EvidenceInput, 'candidateSha' | 'runSha' | 'dirty' | 'requiredClasses' | 'envelopes'> & Partial<EvidenceInput>) =>
  validateRaw({ native: NATIVE(), receiptProblems: [], ...i });
const WITNESSES: Obligation[] = [
  { id: 'p', rule: 'behavior.proof', class: 'property', assertions: ['B15 seeded calculator overrides incorrect model verdicts'] },
  { id: 'm', rule: 'behavior.proof', class: 'model', assertions: ['B18 all 137257 bounded voice traces pass'] },
  { id: 'r', rule: 'behavior.proof', class: 'replay', assertions: ['executes every registered voice fixture'] },
  { id: 'i', rule: 'behavior.proof', class: 'integration', assertions: ['parseGrade accepts a good reply'] },
];

describe('buildCheckEnvelopes and validateRunEvidence', () => {
  it('builds valid trust-loop/check-v1 envelopes and passes validation for a clean run', () => {
    const required: CheckClass[] = ['unit', 'static', 'integration', 'property', 'model', 'mutation', 'replay', 'browser'];
    const envelopes = buildCheckEnvelopes(validRun(), required, WITNESSES);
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
      obligations: WITNESSES,
    });
    expect(verdict.state).toBe('COMPLETE');
    expect(verdict.ok).toBe(true);
    expect(verdict.problems).toEqual([]);
    expect(verdict.unproven).toEqual([]);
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

  it('reports an uncited duplicate test name as a warning without failing the verdict', () => {
    const base = validRun();
    const dup: TutorTestRow = {
      file: 'qa/src/merge.test.ts',
      name: 'judgeMerge: may the agent merge this PR without the parent? requires trusted workflow evidence even when the rollup is green or absent',
      status: 'passed',
    };
    const run: TutorRunInput = { ...base, tests: [...base.tests, dup, { ...dup }] };
    const envelopes = buildCheckEnvelopes(run, ['unit']);
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['unit'], envelopes });
    expect(verdict.ok).toBe(true);
    expect(verdict.problems).toEqual([]);
    expect(verdict.warnings.join(' ')).toMatch(/duplicate assertion.*judgeMerge/i);
  });

  it('rejects a missing required check class', () => {
    const envelopes = buildCheckEnvelopes(validRun(), ['unit', 'static']);
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['unit', 'static', 'fuzz'], envelopes });
    expect(verdict.ok).toBe(false);
    expect(verdict.state).toBe('UNPROVEN');
    expect(verdict.completed).toEqual(['unit', 'static']);
    expect(verdict.unproven.join(' ')).toMatch(/no named fuzz witness/i);
  });

  it('rejects swapped property evidence presented as fuzz', () => {
    const [prop] = buildCheckEnvelopes(validRun(), ['property'], WITNESSES);
    const swapped: CheckEnvelope = { ...prop!, id: 'fuzz', type: 'property' };
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['fuzz'], envelopes: [swapped] });
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(' ')).toMatch(/mismatch|missing.*fuzz/i);
  });

  it('does not complete fuzz from a consistently relabelled property envelope without a cited fuzz witness', () => {
    const [prop] = buildCheckEnvelopes(validRun(), ['property'], WITNESSES);
    const relabelled: CheckEnvelope = { ...prop!, id: 'fuzz', type: 'fuzz' };
    const verdict = validateRunEvidence({
      candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['fuzz', 'property'],
      envelopes: [prop!, relabelled], obligations: [WITNESSES[0]!],
    });
    expect(verdict.completed).toEqual(['property']);
    expect(verdict.state).toBe('UNPROVEN');
    expect(verdict.unproven.join(' ')).toMatch(/no named fuzz witness/i);
  });

  it('leaves property UNPROVEN for a parser change satisfied only by an unrelated calculator property row', () => {
    const required: CheckClass[] = ['unit', 'static', 'property'];
    const noWitness: Obligation[] = [{ id: 'unit', rule: 'check.classes', class: 'unit' }];
    const verdict = validateRunEvidence({
      candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: required,
      envelopes: buildCheckEnvelopes(validRun(), required, noWitness), obligations: noWitness, capabilities: ['brain.parse'],
    });
    expect(verdict.completed).toEqual(['unit', 'static']);
    expect(verdict.state).toBe('UNPROVEN');
    expect(verdict.unproven).toEqual(['no named property witness for brain.parse']);
  });

  it('flags a cited deep witness that did not run instead of completing the class', () => {
    const missing: Obligation[] = [{ id: 'p', rule: 'behavior.proof', class: 'property', assertions: ['never ran'] }];
    const verdict = validateRunEvidence({
      candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['property'],
      envelopes: buildCheckEnvelopes(validRun(), ['property'], missing), obligations: missing,
    });
    expect(verdict.state).toBe('INCOMPLETE');
    expect(verdict.problems.join('\n')).toMatch(/obligation p: missing assertion "never ran"/);
  });

  describe('native run integrity', () => {
    const codexRun = (): TutorRunInput => ({
      ...validRun(),
      report: { ...validRun().report, ok: false, steps: [{ name: 'checks', status: 'pass' }, { name: 'test', status: 'fail' }] },
      tests: [{ file: 'backend/src/brain/parse.test.ts', name: 'parseGrade accepts a good reply', status: 'passed' }],
    });
    const verdictFor = (run: TutorRunInput, correctionsPresent = true) => {
      const required: CheckClass[] = ['unit', 'static'];
      return validateRunEvidence({
        candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: required,
        envelopes: buildCheckEnvelopes(run, required),
        native: { ok: run.report.ok, steps: run.report.steps, correctionsPresent },
      });
    };

    it('rejects a partially failed run: report.ok false, failed test step, no typecheck', () => {
      const verdict = verdictFor(codexRun());
      const text = verdict.problems.join('\n');
      expect(verdict.ok).toBe(false);
      expect(verdict.state).toBe('INCOMPLETE');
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

    it('requires the test and offline steps for replay and mutate for mutation', () => {
      const steps = validRun().report.steps.filter((s) => !['offline', 'mutate'].includes(s.name));
      const verdict = validateRunEvidence({
        candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: ['replay', 'mutation'], envelopes: [],
        obligations: WITNESSES, native: { ok: true, steps, correctionsPresent: true },
      });
      expect(verdict.problems.join('\n')).toMatch(/"offline" is missing[\s\S]*"mutate" is missing/);
    });
  });

  it('carries receipt problems and obligation-less rules as UNPROVEN or INCOMPLETE', () => {
    const obligations: Obligation[] = [
      { id: 'voice-relay-model', rule: 'model.scope', class: 'model' },
      { id: 'voice-relay-model', rule: 'model.freshness', class: 'model' },
      { id: 'x', rule: 'mystery.rule', class: 'unit' },
    ];
    const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: [], envelopes: [], obligations });
    expect(verdict.state).toBe('UNPROVEN');
    expect(verdict.unproven.join('\n')).toMatch(/voice-relay-model \(model\.scope\)/);
    expect(verdict.unproven.join('\n')).toMatch(/voice-relay-model \(model\.freshness\)/);
    expect(verdict.unproven.join('\n')).toMatch(/x \(mystery\.rule\)/);
    const evaluated = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: [], envelopes: [], obligations, freshness: [] });
    expect(evaluated.unproven.join('\n')).not.toMatch(/model\.freshness/);
    const drift = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: [], envelopes: [], obligations, freshness: ['drift'] });
    expect(drift.state).toBe('INCOMPLETE');
    const stale = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: [], envelopes: [], receiptProblems: ['receipt.json is missing'] });
    expect(stale.state).toBe('UNPROVEN');
    expect(stale.unproven).toEqual(['receipt.json is missing']);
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

  describe('named obligation assertions', () => {
    const INVALID = ['parseGrade rejects a reply whose items is not a list', 'extractJson throws on truncated JSON'];
    const obligations: Obligation[] = [
      { id: 'brain.parse.invalid', rule: 'boundary.validity', class: 'unit', capability: 'brain.parse', assertions: INVALID },
      { id: 'voice.recovery.browser', rule: 'behavior.proof', class: 'browser', assertions: ['J18 talk stall: recovers cleanly'] },
    ];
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

    it('rejects a run where one cited assertion never ran, naming the obligation', () => {
      const verdict = verdictFor(withTests(cited().slice(0, 1)));
      expect(verdict.ok).toBe(false);
      expect(verdict.problems.join('\n')).toMatch(/brain\.parse\.invalid.*missing.*extractJson throws on truncated JSON/);
    });

    it('rejects a skipped cited assertion', () => {
      const verdict = verdictFor(withTests(cited('skipped')));
      expect(verdict.problems.join('\n')).toMatch(/brain\.parse\.invalid.*skipped/);
    });

    it('rejects a failed cited assertion', () => {
      const verdict = verdictFor(withTests(cited('failed')));
      expect(verdict.problems.join('\n')).toMatch(/brain\.parse\.invalid.*failed/);
    });

    it('rejects a cited name that appears twice as ambiguous', () => {
      const verdict = verdictFor(withTests([...cited(), cited()[0]!]));
      expect(verdict.ok).toBe(false);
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
});

describe('formatEvidenceSummary', () => {
  const plan = (changedPaths: string[]): PolicyPlan => ({
    schema: 'trust-loop/plan-v1', changedPaths, changedCapabilities: [], impactedCapabilities: [], requiredClasses: [],
    stages: {}, obligations: [], gaps: [], commands: {}, ledger: null,
    identity: { base: 'origin/main', commit: SHA, worktree: false, cli: { version: '1', digest: 'd' } },
  });
  const verdict = validateRunEvidence({ candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: [], envelopes: [], receiptProblems: ['receipt.json is missing'] });

  it('states an empty diff explicitly and lists UNPROVEN entries separately from problems', () => {
    const text = formatEvidenceSummary(plan([]), verdict);
    expect(text).toMatch(/diff: EMPTY \(origin\/main vs candidate\)/);
    expect(text).toMatch(/evidence \(report-only\): UNPROVEN\ncompleted[\s\S]*unproven \(1\):\n {2}- receipt\.json is missing/);
    expect(text).not.toMatch(/problems \(/);
  });

  it('counts changed paths for a real diff', () => {
    expect(formatEvidenceSummary(plan(['a.ts']), verdict)).toMatch(/diff: 1 changed path\(s\) against origin\/main/);
  });
});
