import { describe, expect, it } from 'vitest';
import { headProblem, judgeSeed, parseSeed, parseSelftestArgs, renderSelftest, selftestExit, type SeedRun } from './selftest';

const patch = (header: string) => `${header}\ndiff --git a/x.ts b/x.ts\n--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-a\n+b\n`;
const SEED = parseSeed('pagefor', patch('# bug: App calls a page as a function (R1)\n# step: checks\n# expect: C4 web/src/App.tsx'));

const step = (name: string, status: 'pass' | 'fail', output = '') => ({ name, command: name, status, durationMs: 1, output });
const report = (steps: ReturnType<typeof step>[]) => ({ ok: steps.every((s) => s.status === 'pass'), steps });
const run = (r: SeedRun['report'], applied = true): SeedRun => ({ applied, applyError: applied ? '' : 'error: patch failed: web/src/App.tsx:54', report: r });

describe('parseSeed', () => {
  it('reads the bug, the step that must fail and the text it must name from the header', () => {
    expect(SEED).toEqual({ name: 'pagefor', bug: 'App calls a page as a function (R1)', step: 'checks', expect: ['C4 web/src/App.tsx'] });
  });

  it('takes several expect lines, all of which must be named', () => {
    const s = parseSeed('x', patch('# bug: b\n# step: test\n# expect: verify.test.ts\n# expect: truthOf'));
    expect(s.expect).toEqual(['verify.test.ts', 'truthOf']);
  });

  it('reads the header only: a "# step:" inside the diff is code, not a header', () => {
    const s = parseSeed('x', `# bug: b\n# step: checks\n# expect: C6\ndiff --git a/a b/a\n+# step: e2e\n`);
    expect(s.step).toBe('checks');
  });

  it.each([
    ['no bug line', '# step: checks\n# expect: C4'],
    ['no step line', '# bug: b\n# expect: C4'],
    ['no expect line', '# bug: b\n# step: checks'],
    ['an unknown step', '# bug: b\n# step: lint\n# expect: C4'],
  ])('refuses a seed with %s, naming the file', (_, header) => {
    expect(() => parseSeed('bad', patch(header))).toThrow(/qa\/selftest\/bad\.patch/);
  });

  it('refuses a seed with no diff', () => {
    expect(() => parseSeed('bad', '# bug: b\n# step: checks\n# expect: C4\n')).toThrow(/no diff/);
  });
});

describe('judgeSeed', () => {
  it('is caught when verify fails at the expected step and that step names every expected text', () => {
    const r = report([step('checks', 'fail', 'C4 web/src/App.tsx:54  render the page as a component'), step('test', 'pass')]);
    expect(judgeSeed(SEED, run(r))).toEqual({ caught: true, reason: 'checks failed and named C4 web/src/App.tsx' });
  });

  it('escapes when verify passes', () => {
    const v = judgeSeed(SEED, run(report([step('checks', 'pass'), step('test', 'pass')])));
    expect(v).toEqual({ caught: false, reason: 'verify passed: the seeded bug escaped' });
  });

  it('is not caught by the wrong check: verify failed, but not at the expected step', () => {
    const v = judgeSeed(SEED, run(report([step('checks', 'pass'), step('test', 'fail', 'C4 web/src/App.tsx')])));
    expect(v.caught).toBe(false);
    expect(v.reason).toBe('verify failed at test, not at checks');
  });

  it('is not caught when the expected step failed for another reason (the text is not named)', () => {
    const v = judgeSeed(SEED, run(report([step('checks', 'fail', 'C8 qa/src/x.ts:1  comment explains a workaround')])));
    expect(v).toEqual({ caught: false, reason: 'checks failed but did not name "C4 web/src/App.tsx"' });
  });

  it('is not caught when a patch no longer applies: the seed must be refreshed, not counted', () => {
    const v = judgeSeed(SEED, run(undefined, false));
    expect(v.caught).toBe(false);
    expect(v.reason).toMatch(/^the patch no longer applies to HEAD: refresh qa\/selftest\/pagefor\.patch \(error: patch failed/);
  });

  it('is not caught when verify wrote no report', () => {
    expect(judgeSeed(SEED, run(undefined))).toEqual({ caught: false, reason: 'verify wrote no report' });
  });

  it('is not caught when the report has no steps', () => {
    expect(judgeSeed(SEED, run({ ok: false, steps: [] })).caught).toBe(false);
  });
});

describe('T57 (X4-8): headProblem: the seeds count only against a HEAD whose own verify passed', () => {
  it('accepts a passing verify of HEAD on a clean tree', () => {
    expect(headProblem({ sha: 'abc1234', dirty: false, ok: true }, 'abc1234')).toBeNull();
  });
  it('refuses no report, another commit, a dirty tree and a failed run', () => {
    expect(headProblem(undefined, 'abc1234')).toMatch(/npm run verify/);
    expect(headProblem({ sha: 'def5678', dirty: false, ok: true }, 'abc1234')).toMatch(/def5678.*abc1234/);
    expect(headProblem({ sha: 'abc1234', dirty: true, ok: true }, 'abc1234')).toMatch(/dirty/);
    expect(headProblem({ sha: 'abc1234', dirty: false, ok: false }, 'abc1234')).toMatch(/did not pass/);
  });
});

describe('selftestExit and renderSelftest', () => {
  const caught = { seed: SEED, verdict: { caught: true, reason: 'checks failed and named C4' } };
  const escaped = { seed: { ...SEED, name: 'flip' }, verdict: { caught: false, reason: 'verify passed: the seeded bug escaped' } };

  it('passes only when every seed is caught', () => {
    expect(selftestExit([caught])).toBe(0);
    expect(selftestExit([caught, escaped])).toBe(1);
  });

  it('fails when there is nothing to run (an empty selftest proves nothing)', () => {
    expect(selftestExit([])).toBe(1);
  });

  it('renders one row per seed and a verdict line', () => {
    const md = renderSelftest([caught, escaped], 'abc1234');
    expect(md).toContain('| pagefor | App calls a page as a function (R1) | checks | caught | checks failed and named C4 |');
    expect(md).toContain('| flip | App calls a page as a function (R1) | checks | ESCAPED | verify passed: the seeded bug escaped |');
    expect(md).toContain('# selftest: FAIL (1 of 2 seeded bugs caught) at abc1234');
  });

  it('escapes pipes in a reason so the table keeps its columns', () => {
    const md = renderSelftest([{ seed: SEED, verdict: { caught: false, reason: 'a | b' } }], 'abc1234');
    expect(md).toContain('a \\| b');
  });
});

describe('parseSelftestArgs', () => {
  it('runs every seed by default', () => expect(parseSelftestArgs([])).toEqual({ only: [] }));
  it('runs the named seeds with --only', () => expect(parseSelftestArgs(['--only', 'flip,pagefor'])).toEqual({ only: ['flip', 'pagefor'] }));
  it('refuses an unknown flag', () => expect(() => parseSelftestArgs(['--fast'])).toThrow(/unknown argument --fast/));
  it('refuses --only with no names', () => expect(() => parseSelftestArgs(['--only'])).toThrow(/--only needs/));
});

it('never counts a skipped step as a detected seeded defect, even when its output names the check', { meta: { guards: ['R108.1'] } }, () => {
  const skipped = { ...step('checks', 'fail', SEED.expect[0]), status: 'skip' };
  expect(judgeSeed(SEED, run({ ok: false, steps: [skipped] })).caught).toBe(false);
});

it('recognizes an exact seed witness split by terminal color codes', { meta: { guards: ['R112.1'] } }, () => {
  const output = 'C4 \u001b[2mweb/src/App.tsx\u001b[22m';
  expect(judgeSeed(SEED, run(report([step('checks', 'fail', output)]))).caught).toBe(true);
});
