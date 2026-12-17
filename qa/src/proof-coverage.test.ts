import { expect, it } from 'vitest';
import { caseGaps, evalGaps } from './proof-coverage';

const expected = [{ id: 'J11', cases: ['J11 first', 'J11 second'], steps: ['1 open'] }];
const first = { title: 'J11 first', status: 'passed', durationMs: 1, steps: [{ name: '1 open', path: 'x.png' }] };
const second = { ...first, title: 'J11 second', steps: [] };
it('rejects missing sibling cases, duplicate results, unmapped cases and missing artifacts', () => {
  expect(caseGaps(expected, [first, second], () => true)).toEqual([]);
  for (const cases of [[first], [first, first], [first, second, second], [second, { ...first, steps: [] }]]) {
    expect(caseGaps(expected, cases, () => true).length).toBeGreaterThan(0);
  }
  expect(caseGaps(expected, [first, second], () => false).join()).toContain('x.png');
});
it('requires fresh offline evidence for each declared suite, including a nonempty replay', () => {
  const good = { suite: 'practice', set: 'synthetic', sha: 'abc', mode: 'replay', runs: [{}], spentCny: 0, dirty: false };
  const assess = (v: unknown) => evalGaps('practice', 'abc', v);
  expect(assess(good)).toEqual([]);
  for (const wrong of [undefined, {}, { runs: [] }, { sha: 'old' }, { mode: 'live' }, { dirty: true }, { suite: 'other' }]) {
    expect(assess(wrong === undefined ? wrong : Object.keys(wrong).length ? { ...good, ...wrong } : wrong).length).toBeGreaterThan(0);
  }
  const reading = { ...good, suite: 'reading', mode: 'scripted' };
  expect(evalGaps('reading', 'abc', { ...reading, passed: false })).toHaveLength(1);
  expect(evalGaps('reading', 'abc', { ...reading, passed: true })).toEqual([]);
});
