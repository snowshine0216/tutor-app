import { expect, it } from 'vitest';
import { OFFLINE, evalGaps } from './proof-coverage';

const ok = { ok: true };
const checks = {
  'key-words': ok, 'opening-words': ok, 'no-repeat-prev': ok, 'no-answer': ok, 'no-wrong-sum': ok, 'whole-meaning': ok, 'no-fallback': ok, 'turn-limit': ok,
};
const row = (id: string, change: object = {}) => ({ item: { id }, checks: { ...checks, ...change } });
const expected = { sheets: [{ id: 'p1', cases: [{ id: 'a' }] }, { id: 'p2', cases: [{ id: 'b' }] }] };
const page = (id: string, found = 4) => ({ id, found });
const report = {
  suite: 'understand', mode: 'replay', sha: 'abc', dirty: false, spentCny: 0, problems: [],
  photo: [page('p1'), page('p2')], cases: [row('a'), row('b')],
};
const gaps = (change: object, want: unknown = expected) => evalGaps('understand', 'abc', { ...report, ...change }, want).length;

it('REPLAY: a stale, incomplete or failed understand replay proves nothing', { meta: { guards: ['R404.17'] } }, () => {
  expect(OFFLINE.understand).toEqual(['--mode', 'replay']);
  expect(gaps({})).toBe(0);
  const { 'no-answer': _n, ...short } = checks;
  const wrong = [
    { sha: 'old' }, { dirty: true }, { spentCny: 1 }, { mode: 'live' }, { problems: ['x'] }, { cases: [row('a')] }, { cases: [row('a'), row('a')] },
    { cases: [row('a'), row('b', { 'no-answer': { ok: false } })] }, { cases: [row('a'), { item: { id: 'b' }, checks: short }] },
    { photo: [page('p1')] }, { photo: [page('p1'), page('p2', 3)] },
  ];
  expect(wrong.map((change) => gaps(change))).toEqual(wrong.map(() => 1));
  expect(gaps({}, null)).toBe(1);
});
