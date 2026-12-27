import { exampleJourney, exampleProof, exampleSources, pngFixture } from './grade-fixture';
import { describe, expect, it } from 'vitest';
import { prepareGradeContext } from './grade-context';
import { VERIFY_STEPS } from './steps';

const report = { sha: 'a'.repeat(40), dirty: false, ok: true, startedAt: '2026-12-17T00:00:00.000Z', steps: VERIFY_STEPS.map((s) => ({ ...s, status: 'pass' })), journeys: [exampleJourney] };
const keys = ['R1.1']; // named, so this row is not read as a declaration
const input = () => ({
  task: 'T999', candidate: report.sha, builderId: 'builder', runId: 'test-run', policyDigest: 'b'.repeat(64),
  evidenceBytes: 'task: T999\nacs:\n  - id: C1\n    kind: unit\n    text: proves behavior\n    evidence: ["test: qa/src/example.test.ts :: detects defect"]\n',
  reportBytes: JSON.stringify(report), testsBytes: JSON.stringify([{ file: 'qa/src/example.test.ts', name: 'detects defect', status: 'passed', guards: keys }]),
  readArtifact: (path: string) => exampleProof(report.sha).get(path) ?? Buffer.from('test content'),
  sources: exampleSources(),
});

const SOURCE = [
  "it('detects defect', { meta: { guards: ['R1.1'] } }, () => { expect(1).toBe(1); });",
  "it('guards regression', { meta: { guards: ['R2.1'] } }, () => { expect(2).toBe(2); });",
].join('\n');
const tree = (text: string) => [{ path: 'qa/src/example.test.ts', text }];
const bothTests = ['detects defect', 'guards regression'].map((name, i) => ({ file: 'qa/src/example.test.ts', name, status: 'passed', guards: [`R${i + 1}.1`] }));
const summary = { rows: 2, groups: 2, members: 2, problems: [], outcomes: bothTests.map((r) => ({ key: r.guards[0], status: 'passed' })) };
const make = (tests: unknown[], recorded: unknown = summary, sources = { candidate: tree(SOURCE), base: tree(SOURCE) }) => {
  const base = exampleProof(report.sha).set('@run/corrections.json', Buffer.from(JSON.stringify(recorded)));
  return { ...input(), sources, testsBytes: JSON.stringify(tests), readArtifact: (p: string) => base.get(p) ?? Buffer.from('test content') };
};

describe('grade request context', () => {
  it('derives criterion identities and binds actual test artifact contents', () => {
    const first = prepareGradeContext(input());
    expect(first.criteria).toEqual(['C1']);
    const artifacts = exampleProof(report.sha).set('@run/screen.png', Buffer.concat([pngFixture, Buffer.from('tampered')]));
    expect(prepareGradeContext({ ...input(), readArtifact: path => artifacts.get(path) }).evidenceDigest).not.toBe(first.evidenceDigest);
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
    expect(prepareGradeContext(make(bothTests)).criteria).toEqual(['C1']);
    expect(() => prepareGradeContext(make([bothTests[0]]))).toThrow(/corrections.*R2\.1.*missing/);
    expect(() => prepareGradeContext(make([bothTests[0]], { ...summary, rows: 1 }))).toThrow(/corrections.*missing/);
    expect(() => prepareGradeContext(make([...bothTests, bothTests[1]]))).toThrow(/corrections.*R2\.1.*duplicate/);
    expect(() => prepareGradeContext(make(bothTests, { ...summary, rows: 1 }))).toThrow(/corrections.*mismatch/);
  });

  it('fails a skipped or wrong-file result by its own key', { meta: { guards: ['R256.1'] } }, () => {
    expect(() => prepareGradeContext(make([bothTests[0], { ...bothTests[1], status: 'failed' }]))).toThrow();
    expect(() => prepareGradeContext(make([bothTests[0], { ...bothTests[1], file: 'qa/src/other.test.ts' }]))).toThrow(/R2\.1.*missing/);
  });

  it('names the key for skipped and failed rows and rejects unguarded nonpassing rows', { meta: { guards: ['R264.3'] } }, () => {
    for (const status of ['skipped', 'failed']) {
      expect(() => prepareGradeContext(make([bothTests[0], { ...bothTests[1], status }])))
        .toThrow(new RegExp(`R2\\.1.*${status}`));
      expect(() => prepareGradeContext(make([...bothTests, {
        file: bothTests[0].file, name: 'unguarded', status,
      }]))).toThrow(new RegExp(`unguarded.*${status}`));
    }
  });

  it('compares the candidate sources with the reviewed base, and needs one', () => {
    const dropped = { candidate: tree(SOURCE.split('\n')[0]), base: tree(SOURCE) };
    const one = { rows: 1, groups: 1, members: 1, problems: [], outcomes: summary.outcomes.slice(0, 1) };
    expect(() => prepareGradeContext(make([bothTests[0]], one, dropped))).toThrow(/R2\.1.*removed/);
    expect(() => prepareGradeContext(make(bothTests, summary, { candidate: tree(SOURCE), base: undefined as never }))).toThrow(/UNPROVEN/);
  });

  it('binds the guard inventory and each check\'s recorded run', () => {
    const first = prepareGradeContext(make(bothTests)).evidenceDigest;
    const renamed = tree(SOURCE.replace('expect(1).toBe(1)', 'expect(3).toBe(3); expect(1).toBe(1)'));
    expect(prepareGradeContext(make(bothTests, summary, { candidate: renamed, base: tree(SOURCE) })).evidenceDigest).not.toBe(first);
    const failedCheck = make(bothTests);
    const read = failedCheck.readArtifact;
    const bytes = Buffer.from(JSON.stringify([{ id: 'C9', status: 'failed' }]));
    expect(() => prepareGradeContext({ ...failedCheck, readArtifact: (p) => (p === '@run/checks.json' ? bytes : read(p)) })).toThrow(/C9 failed/);
  });
});

// A request whose one guarded case is declared as `title`, and whose run recorded `recorded`.
const named = (title: string, recorded = title) => {
  const key = 'R1.1';
  const source = `it(${JSON.stringify(title)}, { meta: { guards: [${JSON.stringify(key)}] } }, () => { expect(1).toBe(1); });`;
  const tree = [{ path: 'qa/src/example.test.ts', text: source }];
  const summary = { rows: 1, groups: 1, members: 1, problems: [], outcomes: [{ key, status: 'passed' }] };
  const proof = exampleProof(report.sha).set('@run/corrections.json', Buffer.from(JSON.stringify(summary)));
  return {
    ...input(), sources: { candidate: tree, base: tree }, readArtifact: (p: string) => proof.get(p) ?? Buffer.from('test content'),
    testsBytes: JSON.stringify([{ file: 'qa/src/example.test.ts', name: recorded, status: 'passed', guards: [key] }]),
  };
};
// The same request, with one journey whose title and step the feature map names with edge spaces.
const walked = () => {
  const journey = { ...exampleJourney, title: 'J1 example ', steps: [{ name: ' 1 screen', path: 'screen.png' }] };
  const map = { journeys: [{ id: 'J1', cases: [journey.title], caseSteps: { [journey.title]: [' 1 screen'] }, steps: [' 1 screen'] }] };
  const i = input();
  return {
    ...i, reportBytes: JSON.stringify({ ...report, journeys: [journey] }),
    readArtifact: (p: string) => (p === 'qa/feature-map.yaml' ? Buffer.from(JSON.stringify(map)) : i.readArtifact(p)),
  };
};

describe('grade request names', () => {
  it('compares a case and a journey by the exact name, edge spaces included', { meta: { guards: ['R258.1'] } }, () => {
    for (const request of [named('ends in a space '), named(' starts with one'), walked()])
      expect(prepareGradeContext(request).criteria).toEqual(['C1']);
    for (const [title, recorded] of [['ends in a space ', 'ends in a space'], ['plain', 'plain ']])
      expect(() => prepareGradeContext(named(title, recorded))).toThrow(/missing case.*extra case/);
    expect(() => prepareGradeContext(named('plain', '  '))).toThrow(/name/);
  });
});
