// T128 (N2): decide in one pure function when a model-written follow-up explains the question.
import { expect, it } from 'vitest';
import { shouldFetchNotes, type ExplainTurn } from './reading-intent';

const base: ExplainTurn = { question: '', assessment: { kind: 'none' }, word: null, pronounce: null };
const wrong: ExplainTurn['assessment'] = { kind: 'verdict', verdict: { right: false } };
const right: ExplainTurn['assessment'] = { kind: 'verdict', verdict: { right: true } };

it('ASK: shouldFetchNotes selects only method, non-word help and wrong verdicts', { meta: { guards: ['R330.11'] } }, () => {
  const cases: [string, ExplainTurn, boolean][] = [
    ['method zh', { ...base, question: '怎么做？' }, true],
    ['method en', { ...base, question: 'how do I solve this?' }, true],
    ['next step', { ...base, question: '下一步呢？' }, true],
    ['does not understand zh', { ...base, question: '我没懂' }, true],
    ['does not understand en', { ...base, question: "I don't understand" }, true],
    ['word meaning', { ...base, question: 'before 是什么意思', word: 'before' }, false],
    ['pronunciation', { ...base, question: 'before 怎么读', pronounce: 'before' }, false],
    ['reading aloud zh', { ...base, question: '请再读一遍' }, false],
    ['reading aloud en', { ...base, question: 'read it' }, false],
    ['confirm', { ...base, question: 'maybe cat', assessment: { kind: 'confirm' } }, false],
    ['retry', { ...base, question: 'not cat', assessment: { kind: 'retry' } }, false],
    ['right verdict', { ...base, question: 'cat', assessment: right }, false],
    ['wrong verdict', { ...base, question: 'dog', assessment: wrong }, true],
  ];
  expect(cases.map(([label, turn]) => [label, shouldFetchNotes(turn)]))
    .toEqual(cases.map(([label, , want]) => [label, want]));
});
