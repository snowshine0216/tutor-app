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
  taskPaths: ['backend/src/x.ts', 'web/src/later.ts'],
  taskLines: [],
  tests: [{ file: 'qa/src/x.test.ts', name: 'report builds the report', status: 'passed' }],
  changedSince: (sha) => (sha === 'abc0000' ? ['qa/evidence/T99.yaml'] : undefined),
  read: (p) => ({ 'qa/src/x.test.ts': "it('builds the report', () => {})", 'qa/evidence/logs/T99.txt': 'commit: abc0000\ndirty: false\nexit: 1' } as Record<string, string>)[p],
  ...over,
});
const problems = (input: JudgeInput) => judge(input).problems;
const withAcs = (input: JudgeInput, acs: JudgeInput['file']['acs']): JudgeInput => ({ ...input, file: { ...input.file, acs } });

describe('judge: is the task proven?', () => {
  it('passes with fresh, existing, right-kind evidence and lists human ACs for the parent', () => {
    const v = judge(base());
    expect(v.problems).toEqual([]);
    expect(v.ok).toBe(true);
    expect(v.forParent).toEqual(['AC3 parent listens']);
  });

  it('a human AC the parent signed off ("parent: <date> <what they saw>") leaves the parent list', () => {
    const signedAc = { id: 'AC3', text: 'parent listens', kind: 'human' as const, evidence: ['parent: 2026-12-11 heard it, fine'] };
    const v = judge(withAcs(base(), [...base().file.acs.slice(0, 2), signedAc]));
    expect(v.problems).toEqual([]);
    expect(v.forParent).toEqual([]);
    expect(v.signed).toEqual(['AC3 parent listens (parent: 2026-12-11 heard it, fine)']);
  });
  it('a sign-off needs a date and what was seen; other evidence cannot sign a human AC', () => {
    const human = (evidence: string[]) => withAcs(base(), [...base().file.acs.slice(0, 2), { id: 'AC3', text: 'x', kind: 'human', evidence }]);
    expect(problems(human(['parent: looks fine']))).toEqual([expect.stringMatching(/AC3.*parent: YYYY-MM-DD/)]);
    expect(problems(human(['parent: 2026-12-11']))).toEqual([expect.stringMatching(/AC3.*parent: YYYY-MM-DD/)]);
    expect(problems(human(['test: qa/src/x.test.ts :: builds']))).toEqual([expect.stringMatching(/AC3: "test" evidence cannot prove a human AC/)]);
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

  it('review #2: a test ref must match a test that passed in the same verify run', () => {
    const ac = base().file.acs[0];
    expect(problems(base({ tests: [{ file: 'qa/src/x.test.ts', name: 'report builds the report', status: 'failed' }] }))).toEqual([expect.stringMatching(/AC1: .*did not pass in this verify run/)]);
    expect(problems(base({ tests: undefined }))).toEqual([expect.stringMatching(/no test results/)]);
    expect(problems(withAcs(base(), [{ ...ac, evidence: ['test: qa/src/y.test.ts :: builds'] }]))[0]).toMatch(/AC1: test "builds" did not run in qa\/src\/y.test.ts/);
  });
  it('review #2: an it.each name with %s matches the expanded titles', () => {
    const ac = base().file.acs[0];
    const tests = [{ file: 'qa/src/g.test.ts', name: 'guard denies rm -rf x (G1)', status: 'passed' as const }];
    expect(problems(withAcs(base({ tests }), [{ ...ac, evidence: ['test: qa/src/g.test.ts :: denies %s (%s)'] }]))).toEqual([]);
  });
  it('review #2: a log carries the commit it was captured at, from a clean tree, with nothing the task touched changed since', () => {
    const ac = base().file.acs[1];
    const log = (text: string) => base({ read: (p) => (p === 'qa/evidence/logs/T99.txt' ? text : base().read(p)) });
    expect(problems(log('exit 1'))).toEqual(['AC2: log qa/evidence/logs/T99.txt has no "commit: <sha>" line; capture it with npm run evidence:log']);
    expect(problems(log('commit: abc0000\ndirty: true'))).toEqual(['AC2: log qa/evidence/logs/T99.txt was captured on a dirty tree']);
    expect(problems(log('commit: fff9999\ndirty: false'))).toEqual(['AC2: log qa/evidence/logs/T99.txt names commit fff9999, which is not in this branch']);
    expect(problems(base({ changedSince: () => ['backend/src/x.ts', 'docs/a.md'] }))).toEqual(['AC2: log qa/evidence/logs/T99.txt is stale: backend/src/x.ts changed since abc0000; capture it again']);
    expect(ac.kind).toBe('api');
  });
  it('a log goes stale only when a file in the task\'s diff changes, not a later task\'s file', () => {
    expect(problems(base({ changedSince: () => ['web/src/other-task.ts'] }))).toEqual([]);
    expect(problems(base({ changedSince: () => ['backend/src/x.ts'] }))).toEqual([expect.stringMatching(/stale: backend\/src\/x.ts/)]);
  });
  it('P2 review #7: a file from the task\'s unnamed follow-up commit (in its diff, QD13) stales the log too', () => {
    expect(problems(base({ changedSince: () => ['web/src/later.ts'] }))).toEqual([expect.stringMatching(/stale: web\/src\/later.ts/)]);
  });
  it('QD12: shared dependency manifests are no task\'s own files, so a later dependency change does not stale a log', () => {
    const owns = { taskPaths: ['backend/src/x.ts', 'package.json', 'package-lock.json', 'qa/package.json'] };
    expect(problems(base({ ...owns, changedSince: () => ['package.json', 'package-lock.json', 'qa/package.json'] }))).toEqual([]);
    expect(problems(base({ ...owns, changedSince: () => ['package.json', 'backend/src/x.ts'] }))).toEqual([expect.stringMatching(/stale: backend\/src\/x.ts changed/)]);
  });
  it('a log from the latest verify run (@run/) is fresh by construction: the run itself is pinned to HEAD', () => {
    const ac = base().file.acs[1];
    const input = base({ read: (p) => (p === '@run/report.md' ? '# verify: PASS' : base().read(p)) });
    expect(problems(withAcs(input, [base().file.acs[0], { ...ac, evidence: ['log: @run/report.md'] }]))).toEqual([]);
  });
  it('review #5: the path rule reads the diff, including a CONFIRM_BELOW change in shared/src/verify.ts', () => {
    expect(problems(base({ taskLines: [{ path: 'shared/src/verify.ts', text: 'export const CONFIRM_BELOW = 0.6;' }] }))).toEqual([expect.stringMatching(/eval.*CONFIRM_BELOW/)]);
    expect(problems(base({ taskLines: [{ path: 'qa/src/evidence.test.ts', text: "text: 'export const CONFIRM_BELOW = 0.6;'" }] }))).toEqual([]);
  });
  it('review #6: a task that changed the harness (checks, guard, hooks, settings) needs a human AC for the parent', () => {
    const [unit, api] = base().file.acs;
    expect(problems(withAcs(base({ taskPaths: ['qa/src/checks/focus.ts', '.claude/settings.json'] }), [unit, api]))).toEqual([expect.stringMatching(/harness.*qa\/src\/checks\/focus.ts.*human AC/)]);
    expect(problems(base({ taskPaths: ['qa/src/checks/focus.ts'] }))).toEqual([]);
  });
  it('QD14 (P2 review #4): the journeys, fixtures and the verify-tutor skill are harness too, since verify runs them', () => {
    const [unit, api] = base().file.acs;
    for (const path of ['qa/e2e/journeys/j1-check.spec.ts', 'qa/fixtures/replies/sheet-1.json', '.claude/skills/verify-tutor/features/README.md']) {
      expect(problems(withAcs(base({ taskPaths: [path] }), [unit, api]))).toEqual([expect.stringMatching(/harness.*human AC/)]);
    }
  });

  it('rejects missing evidence: no refs, a test name that is not there, a log file that does not exist', () => {
    const file = base().file;
    expect(problems(base({ file: { ...file, acs: [{ ...file.acs[0], evidence: [] }] } }))).toEqual(['AC1: no evidence']);
    expect(problems(base({ file: { ...file, acs: [{ ...file.acs[0], evidence: ['test: qa/src/x.test.ts :: renders'] }] } }))[0]).toMatch(/AC1: test "renders" did not run/);
    expect(problems(base({ file: { ...file, acs: [{ ...file.acs[1], evidence: ['log: qa/evidence/logs/none.txt'] }] } }))[0]).toMatch(/AC2: .*none.txt does not exist/);
  });

  it('rejects the wrong kind: a unit test cannot prove a UI AC', () => {
    const file = base().file;
    expect(problems(base({ file: { ...file, acs: [{ id: 'AC4', text: 'page shows marks', kind: 'ui', evidence: ['test: qa/src/x.test.ts :: builds'] }] } })))
      .toEqual(['AC4: "test" evidence cannot prove a ui AC (use journey)']);
  });

  describe('P2 review #1: a ui AC is proven by a journey step that passed in this verify run, not by any file that exists', () => {
    const j4 = { title: 'J4 talk', status: 'passed', durationMs: 1, steps: [{ name: '3 sheet-on-screen', path: 'e2e/j4/03.png' }, { name: '4 confirmed-by-voice', path: 'e2e/j4/04.png' }], video: 'e2e/j4/video.webm' };
    const ui = (evidence: string[], journeys: unknown[] = [j4]) => {
      const i = base({ report: { ...report, journeys } as JudgeInput['report'] });
      return problems(withAcs(i, [{ id: 'AC5', text: 'marks by voice', kind: 'ui', evidence }]));
    };
    it('accepts a named step screenshot and the video of a passed journey', () => {
      expect(ui(['journey: J4 :: 4 confirmed-by-voice', 'journey: J4 :: video'])).toEqual([]);
    });
    it('refuses a plain file path, even one that exists', () => {
      expect(ui(['screenshot: qa/src/x.test.ts'])).toEqual(['AC5: "screenshot" evidence cannot prove a ui AC (use journey)']);
    });
    it('refuses a journey that failed or did not run, and a step it does not have', () => {
      expect(ui(['journey: J4 :: 4 confirmed'], [{ ...j4, status: 'failed' }])).toEqual(['AC5: journey J4 did not pass in this verify run (failed)']);
      expect(ui(['journey: J5 :: 2 how-to-write'])).toEqual(['AC5: journey J5 did not run in this verify run']);
      expect(ui(['journey: J4 :: 9 nothing'])).toEqual(['AC5: journey J4 has no step "9 nothing" in this verify run']);
      expect(ui(['journey: J4 :: video'], [{ ...j4, video: undefined }])).toEqual(['AC5: journey J4 has no video in this verify run']);
    });
    it('asks for the step', () => {
      expect(ui(['journey: J4'])).toEqual(['AC5: name the step (journey: <J-id> :: <step> or video)']);
    });
  });

  it('path rule: a task that changed brain prompts or persona needs eval evidence', () => {
    expect(problems(base({ taskPaths: ['backend/src/brain/prompts.ts'] }))).toEqual([expect.stringMatching(/eval.*backend\/src\/brain\/prompts.ts/)]);
    const withEval = base({ taskPaths: ['backend/src/voice/persona.ts'], read: (p) => (p === 'qa/runs/e/eval.json' ? '{"sha":"abc0000","dirty":false}' : base().read(p)) });
    const file = withEval.file;
    expect(problems({ ...withEval, file: { ...file, acs: [...file.acs, { id: 'AC5', text: 'no regression', kind: 'eval', evidence: ['eval: qa/runs/e/eval.json'] }] } })).toEqual([]);
  });

  it('P3 review #1: eval evidence is a fresh eval log or eval.json, not any file that exists', () => {
    const files: Record<string, string> = {
      'README.md': '# readme', 'qa/evals/practice/r.json': '[]', 'qa/runs/e/eval.json': '{"sha":"abc0000","dirty":true}',
    };
    const input = (evidence: string[], over: Partial<JudgeInput> = {}) => {
      const b = base({ read: (p) => files[p] ?? base().read(p), ...over });
      return withAcs(b, [...b.file.acs, { id: 'AC5', text: 'eval', kind: 'eval', evidence }]);
    };
    expect(problems(input(['eval: README.md']))).toEqual([expect.stringMatching(/AC5: eval evidence is a captured eval log .* README.md is none/)]);
    expect(problems(input(['eval: qa/evals/practice/r.json']))).toEqual(['AC5: name an eval log or a run\'s eval.json, not only recorded data']);
    expect(problems(input(['eval: qa/runs/e/eval.json']))).toEqual(['AC5: eval qa/runs/e/eval.json was run on a dirty tree']);
    const stale = input(['eval: qa/evidence/logs/T99.txt', 'eval: qa/evals/practice/r.json'], { changedSince: () => ['backend/src/x.ts'] });
    expect(problems(stale)).toContainEqual('AC5: eval qa/evidence/logs/T99.txt is stale: backend/src/x.ts changed since abc0000; capture it again');
    expect(problems(input(['eval: qa/evidence/logs/T99.txt', 'eval: qa/evals/practice/r.json']))).toEqual([]);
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
