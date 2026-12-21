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
  const good = { suite: 'practice', set: 'synthetic', sha: 'abc', mode: 'replay', runs: [{ id: 'a', model: 'm', effort: 'low', kind: 'practice', findings: [] }], spentCny: 0, dirty: false };
  const assess = (v: unknown) => evalGaps('practice', 'abc', v, good.runs);
  expect(assess(good)).toEqual([]);
  for (const wrong of [undefined, {}, { runs: [] }, { sha: 'old' }, { mode: 'live' }, { dirty: true }, { suite: 'other' }]) {
    expect(assess(wrong === undefined ? wrong : Object.keys(wrong).length ? { ...good, ...wrong } : wrong).length).toBeGreaterThan(0);
  }
  const reading = { ...good, suite: 'reading', mode: 'scripted', failures: { reading: [], talk: [], math: [], worksheet: [], explanation: [] }, figure: figureOk };
  expect(evalGaps('reading', 'abc', { ...reading, passed: false })).toHaveLength(1);
  expect(evalGaps('reading', 'abc', { ...reading, passed: true })).toEqual([]);
});

const figureOk = { figureGrading: [], figureSameStem: [], figureOldRecording: [], figureReading: [], figureTextMerged: [] };
const scripted = { suite: 'reading', sha: 'abc', spentCny: 0, dirty: false, mode: 'scripted', passed: true, failures: { reading: [], talk: [], math: [], worksheet: [], explanation: [] }, figure: figureOk };

it('T106 C the scripted reading report keeps five failure groups and gates figure retention separately', () => {
  expect(evalGaps('reading', 'abc', scripted)).toEqual([]);
  const { figure: _f, ...noFigure } = scripted;
  expect(evalGaps('reading', 'abc', noFigure)).toHaveLength(1);
  expect(evalGaps('reading', 'abc', { ...scripted, figure: { ...figureOk, figureSameStem: ['same-stem-figures-merged'] } })).toHaveLength(1);
  expect(evalGaps('reading', 'abc', { ...scripted, figure: { ...figureOk, extra: [] } })).toHaveLength(1);
  const { figureReading: _r, ...short } = figureOk;
  expect(evalGaps('reading', 'abc', { ...scripted, figure: short })).toHaveLength(1);
  expect(evalGaps('reading', 'abc', { ...scripted, failures: { ...scripted.failures, figureGrading: [] } })).toHaveLength(1);
});

it('rejects failed, missing and substituted replay cases but allows reported quality findings', () => {
  const rows = [{ id: 'a', model: 'm', effort: 'low', kind: 'practice', findings: [{ check: 'diversity' }] }];
  const report = { suite: 'practice', sha: 'abc', set: 'synthetic', mode: 'replay', spentCny: 0 };
  const check = (runs: unknown[]) => evalGaps('practice', 'abc', { ...report, dirty: false, runs }, rows);
  for (const row of [{}, { ...rows[0], error: 'no reply recorded' }, { ...rows[0], id: 'b' }, { ...rows[0], ok: false }]) {
    expect(check([row])).not.toEqual([]);
  }
  expect(check([...rows, ...rows])).not.toEqual([]);
  expect(check(rows)).toEqual([]);
});

it('checks exact model, effort and repetition against recorded grading and worksheet cases', () => {
  const row = { case: 'first', repeat: 1, model: 'm', effort: 'low' };
  const metadata = { sha: 'abc', dirty: false, spentCny: 0, mode: 'replay', set: 'synthetic' };
  const grade = (value: object) => evalGaps('grading', 'abc', { ...metadata, suite: 'grading', runs: [value] }, [row]);
  const valid = { ...row, ok: true, items: [{ n: 1 }] };
  expect(grade(valid)).toEqual([]);
  for (const change of [{ ok: false }, { error: 'unreadable' }, { items: [] }, { repeat: 2 }, { model: 'other' }]) {
    expect(grade({ ...valid, ...change })).not.toEqual([]);
  }
  const sheet = (value: object) => evalGaps('worksheets', 'abc', {
    ...metadata, suite: 'worksheets', runs: [{ id: 'first', model: 'm', effort: 'low', findings: [], ...value }],
  }, [row]);
  expect(sheet({})).toEqual([]);
  expect(sheet({ error: 'no such case' })).not.toEqual([]);
  expect(sheet({ effort: 'different' })).not.toEqual([]);
});
