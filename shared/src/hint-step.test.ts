import { expect, it } from 'vitest';
import { givesAnswer, hintGivesAnswer } from './hint';

// Subtraction across ten, 11 - 2 to 18 - 9, by 破十法: the ones are added back at the end.
const facts = Array.from({ length: 8 }, (_, i) => i + 1).flatMap((ones) =>
  Array.from({ length: 9 - ones }, (_, i) => ({ ones, less: ones + 1 + i })));
const hints = facts.flatMap(({ ones, less }) => ['个位的', ''].map((place) => ({
  hint: `先算10减${less}，再把${place}${ones}加上去。`, answer: String(10 + ones - less), question: `${10 + ones} - ${less} = □`,
})));

it('KEEP: a number put on or taken away with 把 is an operand, also when it follows or equals the answer', { meta: { guards: ['R366.82'] } }, () => {
  expect(hints).toHaveLength(72);
  expect(hints.filter(({ hint, answer, question }) => givesAnswer(hint, answer, question))).toEqual([]);
  expect(givesAnswer('把飞走的1只划掉。', '1', '2只鸟飞走1只，还剩几只？')).toBe(false);
  expect(givesAnswer('先摆10个，再把5个拿走。', '5', '10 - 5 = □')).toBe(false);
});

it('KEEP: 把 with a number never excuses a stated answer', { meta: { guards: ['R366.83'] } }, () => {
  const stated = ['把5个拿走，剩5个。', '再把5加上去就是答案。', '把5加上去是5。', '把答案5写上去。', '把5填上去。', '把5个拿走。答案是5。', '把10拿走5个，是5。'];
  expect(stated.filter((hint) => !givesAnswer(hint, '5', '10 - 5 = □'))).toEqual([]);
  expect(givesAnswer('先算10减7，再把个位的4加上去。', '4', '11 - 7 = □')).toBe(true); // the question never shows 4
});

it('KEEP: an added number followed by its count endpoint is the missing addend, not a starting step', { meta: { guards: ['R366.84'] } }, () => {
  const doubles = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => ({ n, answer: String(n), q_zh: `${n} + □ = ${2 * n}`, q_en: `${n} + □ = ${2 * n}` }));
  expect(doubles.filter(({ n, ...item }) => !hintGivesAnswer(`Add ${n} and count on to ${2 * n}.`, item))).toEqual([]);
  expect(doubles.filter(({ n, ...item }) => hintGivesAnswer(`Start at ${n} and count on to ${2 * n}.`, item))).toEqual([]);
  expect(doubles.filter(({ n, ...item }) => hintGivesAnswer(`Start at ${n} and count up to ${2 * n}.`, item))).toEqual([]);
  expect(doubles.filter(({ n, ...item }) => !hintGivesAnswer(`Add ${n} and count up to ${2 * n}.`, item))).toEqual([]);
  expect(doubles.filter(({ n, ...item }) => hintGivesAnswer(`从${n}数到${2 * n}，数了几下？`, item))).toEqual([]);
});
