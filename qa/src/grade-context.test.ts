import { exampleJourney, exampleProof } from './grade-fixture';
import { describe, expect, it } from 'vitest';
import { prepareGradeContext } from './grade-context';
import { VERIFY_STEPS } from './steps';

const report = { sha: 'a'.repeat(40), dirty: false, ok: true, startedAt: '2026-12-17T00:00:00.000Z', steps: VERIFY_STEPS.map((s) => ({ ...s, status: 'pass' })), journeys: [exampleJourney] };
const input = () => ({
  task: 'T999', candidate: report.sha, builderId: 'builder', runId: 'test-run', policyDigest: 'b'.repeat(64),
  evidenceBytes: 'task: T999\nacs:\n  - id: C1\n    kind: unit\n    text: proves behavior\n    evidence: ["test: qa/src/example.test.ts :: detects defect"]\n',
  reportBytes: JSON.stringify(report), testsBytes: JSON.stringify([{ file: 'qa/src/example.test.ts', name: 'detects defect', status: 'passed' }]),
  readArtifact: (path: string) => exampleProof(report.sha).get(path) ?? Buffer.from('test content'),
});

describe('grade request context', () => {
  it('derives criterion identities and binds actual test artifact contents', () => {
    const first = prepareGradeContext(input());
    expect(first.criteria).toEqual(['C1']);
    expect(prepareGradeContext({ ...input(), readArtifact: path => exampleProof(report.sha).get(path) ?? Buffer.from('tampered') }).evidenceDigest).not.toBe(first.evidenceDigest);
  });
  it.each([
    { dirty: true }, { sha: 'c'.repeat(40) }, { ok: false }, { steps: report.steps.slice(1) },
    { steps: [...report.steps, report.steps[0]] }, { steps: [{ ...report.steps[0], status: 'skip' }, ...report.steps.slice(1)] },
  ])('rejects dirty, stale, partial or skipped reports %j', (change) => {
    expect(() => prepareGradeContext({ ...input(), reportBytes: JSON.stringify({ ...report, ...change }) })).toThrow();
  });
  it('rejects a fabricated empty journey list or empty offline evidence', () => {
    expect(() => prepareGradeContext({ ...input(), reportBytes: JSON.stringify({ ...report, journeys: [] }) })).toThrow();
    expect(() => prepareGradeContext({ ...input(), readArtifact: () => Buffer.from('[]') })).toThrow();
  });
  it('rejects missing or skipped results and missing artifacts', () => {
    expect(() => prepareGradeContext({ ...input(), testsBytes: '[]' })).toThrow();
    expect(() => prepareGradeContext({ ...input(), testsBytes: '[{"status":"skipped"}]' })).toThrow();
    expect(() => prepareGradeContext({ ...input(), readArtifact: () => undefined })).toThrow();
  });
  it('rejects duplicate criterion IDs and wrong task', () => {
    const i = input();
    expect(() => prepareGradeContext({ ...i, evidenceBytes: i.evidenceBytes + i.evidenceBytes.split('acs:\n')[1] })).toThrow();
    expect(() => prepareGradeContext({ ...i, task: 'T998' })).toThrow();
  });
  it('hashes report and execution results rather than their path alone', () => {
    expect(prepareGradeContext({ ...input(), testsBytes: input().testsBytes + '\n' }).evidenceDigest).not.toBe(prepareGradeContext(input()).evidenceDigest);
  });
  it('recomputes exact correction membership and rejects omitted, duplicated or summary-mismatched tests', { meta: { guards: ['R121.1'] } }, () => {
    const ledger = [
      '| R1 | 2026-12-17 | first | test | test: qa/src/example.test.ts :: detects defect |',
      '| R2 | 2026-12-18 | second | test | test: qa/src/example.test.ts :: guards regression |',
    ].join('\n');
    const bindings = [
      { id: 'R1', ref: 'test: qa/src/example.test.ts :: detects defect', names: ['detects defect'] },
      { id: 'R2', ref: 'test: qa/src/example.test.ts :: guards regression', names: ['guards regression'] },
    ];
    const bothTests = [
      { file: 'qa/src/example.test.ts', name: 'detects defect', status: 'passed' },
      { file: 'qa/src/example.test.ts', name: 'guards regression', status: 'passed' },
    ];
    const make = (tests: unknown[], summary = { rows: 2, groups: 2, members: 2, problems: [] }) => {
      const base = exampleProof(report.sha);
      base.set('docs/qa/corrections.md', Buffer.from(ledger));
      base.set('qa/correction-cases.json', Buffer.from(JSON.stringify(bindings)));
      base.set('@run/corrections.json', Buffer.from(JSON.stringify(summary)));
      return { ...input(), testsBytes: JSON.stringify(tests), readArtifact: (p: string) => base.get(p) ?? Buffer.from('test content') };
    };
    expect(prepareGradeContext(make(bothTests)).criteria).toEqual(['C1']);
    expect(() => prepareGradeContext(make([bothTests[0]]))).toThrow(/corrections|missing/i);
    expect(() => prepareGradeContext(make([bothTests[0]], { rows: 1, groups: 1, members: 1, problems: [] }))).toThrow(/corrections|missing/i);
    expect(() => prepareGradeContext(make([...bothTests, bothTests[1]]))).toThrow(/corrections|ambiguous/i);
    expect(() => prepareGradeContext(make(bothTests, { rows: 1, groups: 1, members: 1, problems: [] }))).toThrow(/corrections|mismatch/i);
  });
});
