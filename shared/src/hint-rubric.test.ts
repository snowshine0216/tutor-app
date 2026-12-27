import { expect, it } from 'vitest';
import { givesAnswer, withoutAnswerHints } from './hint';

type Case = readonly [question: string, answer: string, hint: string, drop: boolean];
const check = (cases: readonly Case[]) => {
  expect(cases.map(([q, a, hint]) => [q, a, hint, givesAnswer(hint, a, q)])).toEqual(cases);
};

const partCounts: readonly Case[] = [
  ['把 4 分成两份。', '2', '4 可以分成 2 和 2。', true],
  ['把 8 分成 2 部分，一边是 6。另一边呢？', '2', '另一边有 2 颗。', true],
  ['把 6 分成两堆，每堆多少？', '2', '先拿 2 颗。', true],
  ['把 9 个棋子分成三组，每组多少？', '3', '每组 3 个。', true],
  ['把 100 个积木分成十组，每组几个？', '10', '每组 10 个。', true],
  ['另一部分是几？', '1', '还差一颗。', true],
  ['把 7 个分成两个部分，其中一个有 5 个。', '2', '放 2 个在右边。', true],
  ['把 6 颗分成两份，每份 3 颗。差多少？', '3', '先看每份的三颗。', false],
  ['4 个同学把 2 个包子分成两份。', '2', '看看这 2 个包子。', false],
  ['Split 5 into one part and a remainder.', '1', 'The remainder is 1.', true],
  ['Split 8 into 2 parts. One has 6.', '2', 'The missing number is 2.', true],
  ['Make two equal piles from 18 counters.', '2', 'Take 2 more.', true],
  ['Split the ribbon into 2 equal shares.', '2', 'Each share is 2 metres.', true],
  ['Divide 18 stickers into three groups.', '3', 'You need 3.', true],
  ['Put 100 counters into ten piles.', '10', 'Each pile has 10.', true],
  ['Put 12 counters in groups of 3.', '3', 'Start by laying out 3 counters.', false],
  ['Put 12 counters in 3 groups of 3.', '3', 'Read each group of 3.', false],
  ['Make equal piles from eight buttons.', '2', 'There are 2 left.', true],
  ['Make equal piles from ten buttons.', '10', 'Start with 10 buttons.', false],
];

it('KEEP: a question’s count of parts, shares, piles or groups does not show the answer', { meta: { guards: ['R366.32'] } }, () => {
  const q_zh = '把 5 分成两部分，一部分是 4，另一部分是几？';
  const q_en = 'Split 5 into two parts. One is 4. What is the other?';
  expect.soft(withoutAnswerHints({ answer: '1', q_zh, q_en, hint_zh: '5 可以分成 4 和 1。', hint_en: '4 + 1 = 5.' }))
    .toEqual({ answer: '1', q_zh, q_en });
  check(partCounts);
});

it('KEEP: English cardinal words from two through twenty work in either text', { meta: { guards: ['R366.33'] } }, () => {
  const words = 'two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
  check(words.flatMap((word, i) => {
    const a = String(i + 2);
    return [
      ['How many counters are left?', a, `There are ${word.toUpperCase()} left.`, true],
      [`Start with ${word} counters. How many fit?`, a, `Touch the ${a} counters.`, false],
    ];
  }));
  check([
    ['How many?', '2', 'The label says atwo.', false],
    ['How many?', '3', 'Read the word thirteen.', false],
    ['How many?', '10', 'Read the word tent.', false],
    ['How many?', '2', 'There are two left.', true],
    ['How many?', '3', 'Look at the three corners.', true],
    ['How many?', '10', 'Look for ten.', true],
    ['There are three birds. What should you do?', '3', '看这 3 只鸟。', false],
  ]);
});

it('KEEP: English one counts as a quantity and pronoun uses stay', { meta: { guards: ['R366.34'] } }, () => {
  check([
    ['How many are left?', '1', 'There is one left.', true],
    ['How many are left?', '1', 'Only one.', true],
    ['How many are left?', '1', 'There is one.', true],
    ['How many are left?', '1', 'The answer is one.', true],
    ['How many are left?', '1', 'One.', true],
    ['How many are left?', '1', 'You need one more.', true],
    ['How many are left?', '1', 'Give away one apple.', true],
    ['Start with one apple. What happens next?', '1', 'Point to the 1 apple.', false],
    ['One is 4. What is the other one?', '1', 'The other part is 1.', true],
    ['How many?', '1', 'Try the other one.', false],
    ['How many?', '1', 'Which one is left?', false],
    ['How many?', '1', 'One is 4.', false],
    ['How many?', '1', 'Try them one by one.', false],
    ['How many?', '1', 'Count one by one.', false],
    ['How many?', '1', 'One of the cards gives a clue.', false],
  ]);
});

it('KEEP: full-width and blank questions obey the usual hint rules', { meta: { guards: ['R366.35'] } }, () => {
  const steps = '要算两步，先算 3 + 4。';
  const parts = '两部分是什么？要用加法还是减法？';
  check([
    ['How many ｓｔｅｐｓ?', '2', steps, true],
    ['   ', '2', steps, true],
    ['\u3000\n\t', '2', steps, true],
    ['', '2', steps, true],
    ['', '2', parts, true],
    ['Add 3 and 4, then take away 5.', '2', steps, false],
  ]);
  const item = { answer: '2', q_zh: '还剩几个？', hint_zh: parts };
  expect(withoutAnswerHints({ ...item, q_en: 'How many are left? (in ｐａｒｔｓ)' })).not.toHaveProperty('hint_zh');
  expect(withoutAnswerHints({ ...item, q_en: '　\n ' })).toHaveProperty('hint_zh', parts);
});

it('KEEP: a line break within one translation keeps a valid parts hint', { meta: { guards: ['R366.36'] } }, () => {
  check([
    ['小猴有 5 个桃子。\n吃了 3 个，还剩几个？', '2', '两部分是什么？要用加法还是减法？', false],
    ['A monkey has 5 peaches.\nIt eats 3. How many are left?', '2', 'What are the two parts? Should you add or subtract?', false],
    ['有 5 颗糖。\n小朋友吃了 4 颗，还剩几颗？', '1', '吃掉的是一部分。要用加法还是减法？', false],
    ['小猴有 5 颗。\n吃了 3 颗，还剩几个部分？', '2', '两部分是什么？要用加法还是减法？', true],
  ]);
});

it('KEEP: modified how many times questions still ask for a count', { meta: { guards: ['R366.37'] } }, () => {
  const hint = '要算两步，先算 3 + 4。';
  check([
    ['How many more times do you add?', '2', hint, true],
    ['How many different times do you subtract?', '2', hint, true],
    ['How many times do you add?', '2', hint, true],
    ['How many addends do you see? Then find the answer.', '2', hint, false],
    ['Times tables start with repeated addition. What is 5 minus 3?', '2', hint, false],
  ]);
});

it('KEEP: both orders of the operation choice allow a parts hint when appropriate', { meta: { guards: ['R366.38'] } }, () => {
  check([
    ['吃了 3 个，还剩几个？', '2', '两部分是什么？要用减法还是加法？', false],
    ['吃了 3 个，还剩几个？', '2', '两部分是什么？用加法还是用减法？', false],
    ['How many are left?', '2', 'What are the two parts? Addition or subtraction?', false],
    ['How many are left?', '2', 'What are the two parts? Subtraction or addition?', false],
    ['How many are left?', '2', 'What are the two parts? Subtract or add?', false],
    ['How many parts are left?', '2', 'What are the two parts? Addition or subtraction?', true],
    ['你的三组里还剩几组？', '2', '两部分是什么？要用减法还是加法？', true],
    ['How many groups are left?', '2', 'What are the two parts? Addition or subtraction?', true],
    ['How many are left?', '2', 'What are the two parts? Addition or subtraction? There are 2 left.', true],
  ]);
});
