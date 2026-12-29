import { expect, it } from 'vitest';
import { givesAnswer } from './hint';

const MORE = '2 个小朋友有 3 个苹果，还要几个才有 5 个？';
const EN3 = '2 children have 3 apples. How many more to make 5?';
const SHARE = '2 个小朋友平均分 4 个苹果，每人几个？';
const SHARE2 = '两个小朋友平均分 4 个苹果，每人几个？';
const LEFT = '有 6 只鸟，飞走 3 只，还剩几只？';
const EN2 = 'Two children share 4 apples. How many each?';
const ENL = 'There are 6 birds. 3 birds fly away. How many are left?';
const WRITE = '十七写作（ ）';
const WRITE_EN = 'Write seventeen as a number.';
const SUB = '13 - 5 = □';
const SHARE4 = '4 个苹果平均分给 2 个小朋友，每人几个？';
const COINS = '小红有 10 块，小蓝有 4 块，给几块一样多？';
const ADD = '3 + □ = 8';
const FIVES = '5 + 5 = □';
const PENS = 'Tom has 5 pens and 3 pencils. How many in all?';
const kept = (hints: readonly string[], answer: string, question: string) =>
  hints.filter((hint) => !givesAnswer(hint, answer, question));
const dropped = (hints: readonly string[], answer: string, question: string) =>
  hints.filter((hint) => givesAnswer(hint, answer, question));

const sums = [
  [MORE, '2', '5 个就是 3 个加 2 个。'], [MORE, '2', '5 个苹果就是 3 个加 2 个。'],
  [EN3, '2', '5 apples are 3 plus 2.'], [EN3, '2', '5 big apples are 3 plus 2.'],
  [MORE, '2', '5 个等于 3 个加 2 个。'], [MORE, '2', '5 只有 3 加 2。'],
  [MORE, '2', '一共 5 个，是 3 个加 2 个。'], [MORE, '2', '5 个可以分成 3 个加 2 个。'],
  [EN3, '2', '5 comes from 3 plus 2.'], [EN3, '2', 'You get 5 with 3 plus 2.'],
  [EN3, '2', '5 makes 3 plus 2.'], [MORE, '2', '3 个加 2 个就够 5 个。'],
  [MORE, '2', '“5”是“3”加“2”。'], [MORE, '2', '3 加“2”等于 5。'],
  [MORE, '2', '凑成 5，用 3 加 2。'], [MORE, '2', '要有 5 个：3 个加 2 个。'],
  [MORE, '2', '2 个加 3 个就是 5 个。'], [MORE, '2', '5 个拿走 3 个剩下 2 个。'],
  [SHARE, '2', '2 + 2 = 4'], [MORE, '2', '●●●●● 就是 ●●● 加 ●●。'],
  [MORE, '2', '3 加 2 等于几，是 5 吗？'], [EN3, '2', 'How many is 3 plus 2, is it 5?'],
] as const;

it('KEEP: a completed sum or difference that names the answer gives it away', { meta: { guards: ['R366.60'] } }, () => {
  expect(sums.filter(([question, answer, hint]) => !givesAnswer(hint, answer, question))).toEqual([]);
});

it('KEEP: two number mentions never complete a sum, and 往回数 is a counting step', { meta: { guards: ['R366.61'] } }, () => {
  expect(givesAnswer('从 4 里拿走 2。', '2', '4 take away 2 leaves □.')).toBe(false);
  expect(givesAnswer('从 6 往回数 3，到几？', '3', LEFT)).toBe(false);
  expect(givesAnswer('从 6 往前数 3，到几？', '3', LEFT)).toBe(false);
  expect(dropped(['3 加几等于 5？', '把 4 个分成两份，每份几个？'], '2', MORE)).toEqual([]);
});

const quotedLeaks = [
  [SHARE, '2', '每人“2 个”。'], [SHARE2, '2', '答案：“两个”'], [SHARE, '2', '每人「2」个。'],
  [SHARE, '2', '每人（2 个）。'], [SHARE, '2', '每人『2 个』。'], [SHARE, '2', '每人《2》个。'],
  [SHARE, '2', '每人**2**个。'], [LEFT, '3', '还剩“3 只”。'], [LEFT, '3', "还剩 '3 只'。"],
  [EN2, '2', 'Each child gets “two”.'], [ENL, '3', 'There are "3 birds" left.'],
  [ENL, '3', "There are '3 birds' left."], [SHARE2, '2', '“两个”就对了。'],
  [WRITE, '17', '“十七”写成 17。'], [WRITE, '17', '“十七”就是 17。'], [WRITE, '17', '写“17”。'],
  [WRITE_EN, '17', '“seventeen” is 17.'], ['17 读作（ ），写成数字', '17', '答案是“十七”。'],
] as const;

it('KEEP: quotation marks and brackets do not hide a stated answer', { meta: { guards: ['R366.62'] } }, () => {
  expect(quotedLeaks.filter(([question, answer, hint]) => !givesAnswer(hint, answer, question))).toEqual([]);
});

it('KEEP: a write-or-read question may quote only its own number word', { meta: { guards: ['R366.63'] } }, () => {
  const stay = ['“十七”里有几个十和几个一？', '先想“十七”的十位写几？', '先看“十七”的第一个字是什么？',
    '先看「十七」的第一个字是什么？', '先看"十七"的第一个字是什么？', "先看'十七'的第一个字是什么？",
    '“十七”里，十在左边还是七在左边？先写哪个数字呢？'];
  expect(kept(stay, '17', WRITE)).toEqual(stay);
  expect(kept(['Does “seventeen” have one ten?'], '17', WRITE_EN)).toEqual(['Does “seventeen” have one ten?']);
  expect(kept(['先看“十七”的第一个字是什么？'], '17', SHARE)).toEqual([]);
});

it('KEEP: a next sentence longer than 40 characters does not finish the step', { meta: { guards: ['R366.64'] } }, () => {
  const hint = 'Add 2. Then the children put all the apples into one basket and count them, 5 apples in all.';
  expect(givesAnswer(hint, '2', EN3)).toBe(false);
  expect(givesAnswer('Add 2. Now there are 5.', '2', EN3)).toBe(true);
});

it('KEEP: an asking word in the next sentence does not finish the step', { meta: { guards: ['R366.65'] } }, () => {
  expect(givesAnswer('Add 2. How many make 5?', '2', EN3)).toBe(false);
  expect(givesAnswer('加上 2。现在一共几个，是 5 个吗？', '2', MORE)).toBe(false);
  expect(givesAnswer('Add 2. Now there are 5.', '2', EN3)).toBe(true);
});

it('KEEP: a quoted number word still leaks when the sentence names the answer again', { meta: { guards: ['R366.66'] } }, () => {
  expect(givesAnswer('去掉 17，再看“十七”。', '17', WRITE)).toBe(true);
  expect(givesAnswer('先看“十七”的第一个字是什么？', '17', WRITE)).toBe(false);
});

it('KEEP: a doubtful "one" in the question does not count as 1', { meta: { guards: ['R366.67'] } }, () => {
  expect(givesAnswer('Take away 1.', '1', 'Ming gives one to Hong. How many are left?')).toBe(true);
  expect(givesAnswer('Take away 1.', '1', 'There is 1 bird. How many after 2 more come?')).toBe(false);
});

const statedQuoted = [
  [WRITE, '17', '答案“十七”'], [WRITE, '17', '答案：“十七”'], [WRITE, '17', '得数是“十七”'],
  [WRITE, '17', '结果：“十七”'], [WRITE_EN, '17', 'answer: “seventeen”'],
] as const;

const probe10Leaks = [
  [SUB, '8', '13 是 5 和 8 合起来的。'], [SUB, '8', '想 8 和 5 能组成 13。'], [SUB, '8', '5 to 8 makes 13.'],
  [SUB, '8', '八和五是十三。'], [SUB, '8', '●●●●●●●● 再来 ●●●●● 是 13。'], [ADD, '5', '3 个朋友加 5 个朋友，来了 8 个。'],
  [SHARE4, '2', '每人〔2〕个'], [SHARE4, '2', '每人‘2’个。'], [SHARE4, '2', '每人`2`个'], [SHARE4, '2', '每人 _2_ 个'],
  [WRITE, '17', '答案“十七”'], [WRITE, '17', '“十七”等于“17”'], [COINS, '3', '给 3 块就行。'],
  [FIVES, '10', '五个五个数，数到十。'], [PENS, '8', '5 pens and 3 pencils make “eight”.'],
  [SHARE4, '2', '两个小朋友，每人两个，用完 4 个。'],
] as const;

it('KEEP: 答案, 得数, 结果 or answer before a quoted number word still states the result', { meta: { guards: ['R366.73'] } }, () => {
  expect([...statedQuoted, ...probe10Leaks].filter(([question, answer, hint]) => !givesAnswer(hint, answer, question))).toEqual([]);
  const stay = ['“十七”里，十在左边还是七在左边？先写哪个数字呢？', '先看“十七”的第一个字是什么？'];
  expect(kept(stay, '17', WRITE)).toEqual(stay);
});

it('KEEP: a quoted number word stays hidden only when the question asks to write or read it', { meta: { guards: ['R366.72'] } }, () => {
  expect(givesAnswer('先看“十七”的第一个字是什么？', '17', WRITE)).toBe(false);
  expect(givesAnswer('先看“十七”的第一个字是什么？', '17', '十七是多少？')).toBe(true);
});
