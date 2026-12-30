import { expect, it } from 'vitest';
import { LONG_PAGE_CHECKS } from './long-page-proof';
import { OFFLINE, evalGaps } from './proof-coverage';

const ok = { ok: true };
const checks = Object.fromEntries(LONG_PAGE_CHECKS.map((name) => [name, ok]));
const page = (id: string, change: object = {}) => ({ id, checks: { ...checks, ...change } });
const expected = { sheets: [{ id: 'math-24' }, { id: 'english-18' }] };
const report = {
  suite: 'long-page', mode: 'replay', sha: 'abc', dirty: false, spentCny: 0, problems: [],
  pages: [page('math-24'), page('english-18')],
};
const gaps = (change: object, want: unknown = expected) =>
  evalGaps('long-page', 'abc', { ...report, ...change }, want).length;

it('a stale, incomplete, dirty or failed long-page replay proves nothing', { meta: { guards: ['R407.4'] } }, () => {
  expect(OFFLINE['long-page']).toEqual(['--mode', 'replay']);
  expect(gaps({})).toBe(0);
  const { 'not-cut-off': _n, ...short } = checks;
  const wrong = [
    { sha: 'old' },
    { dirty: true },
    { spentCny: 1 },
    { mode: 'live' },
    { problems: ['x'] },
    { pages: [page('math-24')] },
    { pages: [page('math-24'), page('math-24')] },
    { pages: [page('math-24'), page('english-18', { 'not-cut-off': { ok: false } })] },
    { pages: [page('math-24'), page('english-18', { 'no-skipped': { ok: false } })] },
    { pages: [page('math-24'), { id: 'english-18', checks: short }] },
  ];
  expect(wrong.map((change) => gaps(change))).toEqual(wrong.map(() => 1));
  expect(gaps({}, null)).toBe(1);
});
