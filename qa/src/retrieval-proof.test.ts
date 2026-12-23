// F08: the retrieval report counts as evidence only with its rows, checked against the committed cases and replies.
import { expect, it } from 'vitest';
import { evalGaps } from './proof-coverage';

const notes = [{ id: 'M1', subject: 'math' }, { id: 'M2', subject: 'math' }];
const cases = { notes, cases: [{ id: 1, subject: 'math' }, { id: 2, subject: 'english' }] }; // no English note: not asked
const replies = [1, 2, 3].map((repeat) => ({ set: 'made-up', repeat, case: 1, calls: [{ text: '{"items":[{"i":0,"notes":[2]}]}' }] }));
const result = (repeat: number) => ({
  set: 'made-up', repeat, gaps: [], fellBack: [], unrecorded: [], unasked: [], differs: [],
  rows: [{ case: 1, got: ['M2'] }, { case: 2, got: [] }],
});
const results = [1, 2, 3].map(result);
const report = { suite: 'retrieval', sha: 'abc', mode: 'scripted', passed: true, spentCny: 0, dirty: false, results };
const gaps = (value: object, expected: unknown = { cases, replies }) => evalGaps('retrieval', 'abc', value, expected);
const second = (change: object) => ({ ...report, results: [result(1), { ...result(2), ...change }, result(3)] });

it('F08 accepts a clean passing retrieval report whose rows match the committed cases and replies', () => {
  expect(gaps(report)).toEqual([]);
  expect(gaps({ ...report, results: [...results, { ...result(1), set: 'private' }] })).toEqual([]); // never gated
  for (const change of [{ passed: false }, { sha: 'old' }, { dirty: true }]) expect(gaps({ ...report, ...change })).toHaveLength(1);
});

it('F08 rejects a retrieval report with a passing header and no result rows', { meta: { guards: ['R246.1'] } }, () => {
  const { results: _r, ...header } = report;
  for (const value of [header, { ...report, results: [] }, second({ rows: [] }), second({ rows: undefined })]) {
    expect(gaps(value)).toHaveLength(1);
  }
});

it('F08 rejects a missing or repeated repeat, a missing case, and a repeat without a committed reply', { meta: { guards: ['R246.2'] } }, () => {
  for (const list of [[result(1), result(3)], [...results, result(3)], [result(1), result(2), result(2)]]) {
    expect(gaps({ ...report, results: list })).toHaveLength(1);
  }
  for (const rows of [[{ case: 1, got: ['M2'] }], [...result(2).rows, { case: 2, got: [] }]]) {
    expect(gaps(second({ rows }))).toHaveLength(1);
  }
  expect(gaps(report, { cases, replies: replies.slice(1) })).toHaveLength(1);
  expect(gaps(report, { cases: { notes, cases: cases.cases.slice(0, 1) }, replies })).toHaveLength(1);
  expect(gaps(report, null)).toHaveLength(1);
});

it('F08 rejects a committed reply that no case used, because the notes of its subject are gone', { meta: { guards: ['R242.11'] } }, () => {
  const unused = [1, 2, 3].map((repeat) => ({ set: 'made-up', repeat, case: 2, calls: [{ text: '{"items":[{"i":0,"notes":[1]}]}' }] }));
  expect(gaps(report, { cases, replies: [...replies, ...unused] })).toHaveLength(1);
});

it('F08 rejects a committed reply beyond the one of each asked case in each repeat', { meta: { guards: ['R242.13'] } }, () => {
  const extra = (change: object) => [...replies, { ...replies[0], ...change }];
  // A case that is not in the file, a second reply that contradicts the first, a repeat other than 1 to 3, another label.
  for (const change of [{ case: 3 }, { calls: [{ text: '{"items":[{"i":0,"notes":[1]}]}' }] }, { repeat: 4 }, { repeat: 1.5 },
    { set: 'private', case: 3 }, { set: 'private' }]) {
    expect(gaps(report, { cases, replies: extra(change) })).toHaveLength(1);
  }
});

it('F08 rejects a committed record with more than the one call the app makes', { meta: { guards: ['R242.14'] } }, () => {
  const contradicting = { text: '{"items":[{"i":0,"notes":[1]}]}' };
  const [first, ...others] = replies;
  expect(gaps(report, { cases, replies: [{ ...first, calls: [...first.calls, contradicting, ...first.calls] }, ...others] })).toHaveLength(1);
});

it('F08 rejects fallback, unasked, unrecorded, differing and contradicting rows', { meta: { guards: ['R246.3'] } }, () => {
  for (const change of [{ fellBack: [1] }, { unasked: [1] }, { unrecorded: [1] }, { differs: [1] }, { gaps: ['missed'] },
    { rows: [{ case: 1, got: ['M1'] }, { case: 2, got: [] }] }, { rows: [{ case: 1, got: ['M2'] }, { case: 2, got: ['M1'] }] }]) {
    expect(gaps(second(change))).toHaveLength(1);
  }
});
