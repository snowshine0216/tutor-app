import { describe, expect, it } from 'vitest';
import { judge, type JudgeInput } from './evidence';

const report = { sha: 'abc123', dirty: false, ok: true };
const base = (over: Partial<JudgeInput> = {}): JudgeInput => ({
  file: {
    task: 'T99',
    acs: [
      { id: 'AC1', text: 'pure builder', kind: 'unit', evidence: ['test: qa/src/x.test.ts :: builds'] },
      { id: 'AC2', text: 'real run', kind: 'api', evidence: ['log: qa/evidence/logs/T99.txt'] },
      { id: 'AC3', text: 'parent listens', kind: 'human', evidence: [] },
    ],
  },
  headSha: 'abc123',
  treeClean: true,
  report,
  taskPaths: ['qa/src/x.ts'],
  read: (p) => ({ 'qa/src/x.test.ts': "it('builds the report', () => {})", 'qa/evidence/logs/T99.txt': 'exit 1' } as Record<string, string>)[p],
  ...over,
});
const problems = (input: JudgeInput) => judge(input).problems;

describe('judge: is the task proven?', () => {
  it('passes with fresh, existing, right-kind evidence and lists human ACs for the parent', () => {
    const v = judge(base());
    expect(v.problems).toEqual([]);
    expect(v.ok).toBe(true);
    expect(v.forParent).toEqual(['AC3 parent listens']);
  });

  it('rejects a report from another commit (stale)', () => {
    expect(problems(base({ headSha: 'def456' }))).toEqual([expect.stringMatching(/stale.*abc123.*def456/)]);
  });
  it('rejects a report from a dirty tree, a failed report, a dirty tree now, and no report at all', () => {
    expect(problems(base({ report: { ...report, dirty: true } }))[0]).toMatch(/uncommitted/);
    expect(problems(base({ report: { ...report, ok: false } }))[0]).toMatch(/did not pass/);
    expect(problems(base({ treeClean: false }))[0]).toMatch(/commit/);
    expect(problems(base({ report: undefined }))[0]).toMatch(/npm run verify/);
  });

  it('rejects missing evidence: no refs, a test name that is not there, a log file that does not exist', () => {
    const file = base().file;
    expect(problems(base({ file: { ...file, acs: [{ ...file.acs[0], evidence: [] }] } }))).toEqual(['AC1: no evidence']);
    expect(problems(base({ file: { ...file, acs: [{ ...file.acs[0], evidence: ['test: qa/src/x.test.ts :: renders'] }] } }))[0]).toMatch(/AC1: test "renders" not found/);
    expect(problems(base({ file: { ...file, acs: [{ ...file.acs[1], evidence: ['log: qa/evidence/logs/none.txt'] }] } }))[0]).toMatch(/AC2: .*none.txt does not exist/);
  });

  it('rejects the wrong kind: a unit test cannot prove a UI AC', () => {
    const file = base().file;
    expect(problems(base({ file: { ...file, acs: [{ id: 'AC4', text: 'page shows marks', kind: 'ui', evidence: ['test: qa/src/x.test.ts :: builds'] }] } })))
      .toEqual(['AC4: "test" evidence cannot prove a ui AC (use screenshot, video)']);
  });

  it('path rule: a task that changed brain prompts or persona needs eval evidence', () => {
    expect(problems(base({ taskPaths: ['backend/src/brain/prompts.ts'] }))).toEqual([expect.stringMatching(/eval.*backend\/src\/brain\/prompts.ts/)]);
    const withEval = base({ taskPaths: ['backend/src/voice/persona.ts'], read: (p) => (p === 'qa/runs/e/eval.json' ? '{}' : base().read(p)) });
    const file = withEval.file;
    expect(problems({ ...withEval, file: { ...file, acs: [...file.acs, { id: 'AC5', text: 'no regression', kind: 'eval', evidence: ['eval: qa/runs/e/eval.json'] }] } })).toEqual([]);
  });

  it('review #2: rejects a task with no ACs or only human ACs, and a test ref without a name', () => {
    const file = base().file;
    expect(problems(base({ file: { ...file, acs: [] } }))).toEqual(['no agent-provable AC: a task needs at least one AC that is not human']);
    expect(problems(base({ file: { ...file, acs: [file.acs[2]] } }))).toEqual(['no agent-provable AC: a task needs at least one AC that is not human']);
    expect(problems(base({ file: { ...file, acs: [{ ...file.acs[0], evidence: ['test: qa/src/x.test.ts'] }] } }))[0]).toMatch(/AC1: name the test/);
  });

  it('review #12: an api AC needs a recorded log, not a unit test', () => {
    const file = base().file;
    expect(problems(base({ file: { ...file, acs: [{ ...file.acs[1], evidence: ['test: qa/src/x.test.ts :: builds'] }] } })))
      .toEqual(['AC2: "test" evidence cannot prove a api AC (use log)']);
  });

  it('review #14: a kind that is an Object prototype key is unknown, not a crash', () => {
    const file = base().file;
    expect(problems(base({ file: { ...file, acs: [{ id: 'AC7', text: 'x', kind: 'toString' as never, evidence: ['test: a :: b'] }] } }))[0]).toMatch(/AC7: unknown kind/);
  });

  it('rejects an unknown evidence type or kind', () => {
    const file = base().file;
    expect(problems(base({ file: { ...file, acs: [{ id: 'AC6', text: 'x', kind: 'vibes' as never, evidence: ['feeling: good'] }] } }))[0]).toMatch(/AC6: unknown kind/);
  });
});
