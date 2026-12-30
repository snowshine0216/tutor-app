// T149: the teaching-talk replay counts as evidence only with every recorded talk and reader reply in it.
import { expect, it } from 'vitest';
import { CHECK_NAMES } from './evals/teach/types';
import { OFFLINE, evalGaps, replayInputs } from './proof-coverage';

const checks = Object.fromEntries(CHECK_NAMES.map((name) => [name, { status: 'pass' }]));
const talk = (id: string, change: object = {}) => ({ transcript: { id, caseId: id, turns: [{ role: 'tutor' }] }, checks: { ...checks, ...change } });
const unplanned = (id: string) => ({ transcript: { id, caseId: id, planProblems: ['wrong end'], turns: [] }, checks: { ...checks, 'plan-valid': { status: 'fail' } } });
const replies = Array.from({ length: 14 }, (_, i) => ({ reply: `r${i}`, right: i < 13, counted: i < 13 }));
const recording = { talks: [{ id: 'a' }, { id: 'b' }], reader: replies };
const report = { suite: 'teach', mode: 'replay', sha: 'abc', dirty: false, spentCny: 0, talks: [talk('a'), talk('b')], reader: replies };
const gaps = (change: object, expected: unknown = recording) => evalGaps('teach', 'abc', { ...report, ...change }, expected);

it('EVAL: npm run verify replays the committed teaching talks', () => {
  expect(OFFLINE.teach).toEqual(['--mode', 'replay']);
  expect(replayInputs.teach).toBe('qa/evals/teach/replies.json');
  expect(gaps({})).toEqual([]);
  expect(gaps({ talks: [talk('a'), unplanned('b')] })).toEqual([]);
});

it('EVAL: a teaching replay that is stale, incomplete or failed proves nothing', { meta: { guards: ['R370.4'] } }, () => {
  const { 'spoken-safety': _s, ...short } = checks;
  const wrong = [
    { sha: 'old' }, { dirty: true }, { spentCny: 1 }, { mode: 'dry' }, { talks: [] }, { talks: [talk('a')] }, { talks: [talk('a'), talk('a')] },
    { talks: [talk('a'), talk('c')] }, { talks: [talk('a'), talk('b', { 'spoken-safety': { status: 'fail' } })] },
    { talks: [talk('a'), { ...talk('b'), checks: short }] }, { talks: [unplanned('a'), unplanned('b')] },
    { reader: replies.slice(1) }, { reader: undefined }, { reader: replies.map((r) => ({ ...r, counted: true })) },
    { reader: replies.map((r) => ({ ...r, counted: false })) },
  ];
  expect(wrong.map((change) => gaps(change).length)).toEqual(wrong.map(() => 1));
  expect(gaps({}, null)).toHaveLength(1);
});
