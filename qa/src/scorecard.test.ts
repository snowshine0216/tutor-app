import { describe, expect, it } from 'vitest';
import { collectFirstRuns, escapeCounts, findingOwners, renderScorecard, type Attempt } from './scorecard';

const commits = [
  { sha: 'aaa', message: 'feat: T42 first' },
  { sha: 'bbb', message: 'fix: follow-up' },
  { sha: 'ccc', message: 'feat: T42b new gate (see T42)' },
  { sha: 'ddd', message: 'docs(qa): T42/T42b proof' },
];
const attempt = (sha: string, second: number, ok = true, dirty = false) => ({
  sha, startedAt: new Date(second * 1000).toISOString(), ok, dirty,
});

describe('T58 first verify', () => {
  it('keeps the earliest clean result even if a later run on the same commit passed', () => {
    const first = attempt('bbb', 2, false);
    const runs = [attempt('ccc', 4), attempt('bbb', 3), first, attempt('aaa', 1, true, true), attempt('other', 0)];
    expect(collectFirstRuns(['T42', 'T42b', 'T4'], commits, runs, {})).toEqual({
      T42: { sha: 'bbb', startedAt: first.startedAt, ok: false },
      T42b: { sha: 'ccc', startedAt: runs[0].startedAt, ok: true },
    });
  });
  it('retains archived observations without local reports and does not copy arbitrary report data', () => {
    const saved = { T42: { sha: 'aaa', startedAt: attempt('aaa', 1).startedAt, ok: false } };
    const runs = [{ ...attempt('ddd', 5), output: 'PRIVATE' }];
    const result = collectFirstRuns(['T42', 'T42b'], commits, runs, saved);
    expect(result.T42).toEqual(saved.T42);
    expect(collectFirstRuns(['T42', 'T42b'], commits, [], result)).toEqual(result);
    expect(JSON.stringify(result)).not.toContain('PRIVATE');
  });
  it('ignores malformed, dirty and off-branch attempts instead of manufacturing a green run', () => {
    const runs = [attempt('aaa', 2, true, true), attempt('zzz', 1), { ...attempt('bbb', 1), startedAt: 'bad' }];
    expect(collectFirstRuns(['T42'], commits, runs, {})).toEqual({});
  });
});

describe('T58 review observations', () => {
  const report = '## Findings\n\n| # | Severity | Finding |\n|---|---|---|\n| 1 | P1 | A |\n| 2 | P2 | B |\n## Questions\n| 3 | P1 | C |';
  it('counts numbered findings only, assigning a cross-task report once by finding number', () => {
    expect(findingOwners(report, 'T54')).toEqual(['T54', 'T54']);
    expect(findingOwners(report, 'T57', ['T42', 'T42b'])).toEqual(['T42', 'T42b']);
    expect(findingOwners('## Findings\nNone.', 'T58')).toEqual([]);
  });
  it('refuses missing or mismatched review data', () => {
    expect(() => findingOwners(report, 'T57', ['T42'])).toThrow();
    expect(() => findingOwners(report.replace('| 2 |', '| 3 |'), 'T57')).toThrow();
    expect(() => findingOwners('## Findings\nUnparsed', 'T54')).toThrow();
  });
});

it('T58 counts tagged escape commits by exact task, including explicit body tags and shared commits', () => {
  const messages = ['escape: T42 old regression', 'fix: T42b escape: new issue', 'fix: T42/T42b escape: shared',
    'fix: T58 repair\n\nescape: T42\nescape: T42', 'docs: T42 how to use escape: in a message', 'fix: T42 unrelated'];
  expect(escapeCounts(messages)).toEqual({ T42: 3, T42b: 2 });
});

it('T58 attributes an explicit escape to the original task instead of the repair ticket', () => {
  expect(escapeCounts(['fix: T58 escape: T42b a regression', 'fix: T42b edge case\n\nescape: missing check'])).toEqual({ T42b: 2 });
});

it('T58 renders unknown first results outside the denominator and links the evidence', () => {
  const first: Record<string, Attempt> = {
    T42: { sha: 'abcdef123', startedAt: '2026-12-11T00:00:00.000Z', ok: false },
    T42b: { sha: '234567890', startedAt: '2026-12-11T00:01:00.000Z', ok: true },
  };
  const md = renderScorecard({ tasks: ['T42', 'T42b', 'T43'], first, findings: ['T42', 'T42'], escapes: { T42b: 1 } });
  expect(md).toContain('1 of 2');
  expect(md).toContain('1 unknown');
  expect(md).toContain('[T42](../../qa/evidence/T42.yaml) | Fail | `abcdef1` | 2 | 0 |');
  expect(md).toContain('[T42b](../../qa/evidence/T42b.yaml) | Pass | `2345678` | 0 | 1 |');
  expect(md).toContain('[T43](../../qa/evidence/T43.yaml) | Unknown | — | 0 | 0 |');
  expect(renderScorecard({ tasks: [], first: {}, findings: [], escapes: {} })).not.toMatch(/NaN|Infinity/);
});
