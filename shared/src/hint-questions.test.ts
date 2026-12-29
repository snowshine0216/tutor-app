import { expect, it } from 'vitest';
import { givesAnswer, withoutAnswerHints } from './hint';

const stays = (hint: string, question: string) =>
  'hint_zh' in withoutAnswerHints({ answer: '2', q_zh: question, hint_zh: hint });

it('KEEP: a parts hint stays for a direct question about how many are left', { meta: { guards: ['R366.22'] } }, () => {
  const hint = '两部分是什么？要用加法还是减法？';
  const questions = [
    '猴子有 5 个桃子，吃了 3 个，还剩几个？', '吃了 3 个，还剩多少个？', '吃了 3 个，剩下几个？', '吃了 3 个，剩几个？',
    'Monkey has 5 peaches and eats 3. How many are left?', 'How many red apples are left?',
    'The teacher gave away 3. How many are left in the basket?', 'How many apples are left after the party?',
    'HOW MANY LITTLE RED APPLES ARE LEFT?', 'How many whole apples are left?', 'How many counterparts are left?',
  ];
  expect(questions.map(q => stays(hint, q))).toEqual(questions.map(() => true));
});

it('KEEP: both languages are checked for a question about parts', { meta: { guards: ['R366.23'] } }, () => {
  const item = { answer: '2', hint_zh: '两部分是什么？要用加法还是减法？' };
  expect(withoutAnswerHints({ ...item, q_zh: '还剩几个？', q_en: 'How many parts are left?' })).not.toHaveProperty('hint_zh');
  expect(withoutAnswerHints({ ...item, q_zh: '还剩几部分？', q_en: 'How many are left?' })).not.toHaveProperty('hint_zh');
  expect(withoutAnswerHints({ ...item, q_zh: '这个图形有几部分？', q_en: 'How many are left?' })).not.toHaveProperty('hint_zh');
  expect(withoutAnswerHints({ ...item, q_zh: '图里还剩几个？', q_en: 'How many bags can you fill?' })).not.toHaveProperty('hint_zh');
  expect(withoutAnswerHints({ ...item, q_zh: '还剩几个？', q_en: 'How many of this part are left?' })).not.toHaveProperty('hint_zh');
  expect(withoutAnswerHints({ ...item, q_zh: '还剩几个？', q_en: 'How many are left?' })).toHaveProperty('hint_zh');
});

it('KEEP: a steps hint is removed when the question counts times', { meta: { guards: ['R366.24'] } }, () => {
  const hint = '要算两步，先算 3 + 4。';
  const questions = ['要用几次加法？', '要用多少次加法？', 'How many times do you add?', 'Which step comes last?'];
  expect(questions.map(q => stays(hint, q))).toEqual(questions.map(() => false));
  expect(givesAnswer(hint, '2', 'The stepmother writes 5 + 3 - 6 = □.')).toBe(false);
  expect(givesAnswer(hint, '2', 'Correct the misstep in 5 + 3 - 6 = □.')).toBe(false);
});

it('KEEP: English two parts follows the same rule', { meta: { guards: ['R366.25'] } }, () => {
  const hint = 'What are the two parts? Should you add or subtract?';
  expect(givesAnswer(hint, '2', 'How many bags?')).toBe(true);
  expect(givesAnswer(hint, '2', 'How many are left?')).toBe(false);
  expect(givesAnswer('Split it into two parts.', '2', 'How many are left?')).toBe(true);
  expect(givesAnswer('Two parts. Read ADD OR SUBTRACT.', '2', 'How many are left?')).toBe(false);
  expect(givesAnswer('Two parts. Read dadd or subtract.', '2', 'How many are left?')).toBe(true);
  expect(givesAnswer('Two parts. Read add or subtractive.', '2', 'How many are left?')).toBe(true);
  expect(givesAnswer('There are two partstores. Add or subtract?', '2', 'How many are left?')).toBe(true);
  expect(givesAnswer('The label says atwo parts.', '2', 'How many bags?')).toBe(false);
});

it('KEEP: English leftover wording is matched as whole words in the question', { meta: { guards: ['R366.26'] } }, () => {
  const hint = '两部分是什么？要用加法还是减法？';
  const questions = [
    'How many are left-handed?', 'How many are leftovers?', 'Somehow many are left. How many bags?',
    'How many bags that are left can you fill?', 'How many kids who are left can swim?',
    'How many bags which are left can you fill?',
  ];
  expect(questions.map(q => stays(hint, q))).toEqual(questions.map(() => false));
});

const englishSplits = [
  { q_en: 'Split 5 into two parts. One is 3. What is the other?', hint_zh: '5 可以分成 3 和 2。', hint_en: '3 + 2 = 5。' },
  { q_en: 'Split 10 into two parts: 8 and ( ).', hint_en: 'You need 2 more.' },
  { q_en: 'Break 5 into two parts: 3 and ___', hint_en: '3 and 2 make 5.' },
];
const chineseSplits = ['两部分', '两个部分'].map(parts => ({
  five: `把 5 分成${parts}，一部分是 3，另一部分是几？`,
  ten: `把 10 分成${parts}，一部分是 8，另一部分是几？`,
}));

it('KEEP: English two parts in the question leaves the answer hidden', { meta: { guards: ['R366.27'] } }, () => {
  expect(englishSplits.map(q => withoutAnswerHints({ answer: '2', ...q })))
    .toEqual(englishSplits.map(({ q_en }) => ({ answer: '2', q_en })));
});

it('KEEP: Chinese two parts in the question leaves the answer hidden', { meta: { guards: ['R366.28'] } }, () => {
  const hints = { hint_zh: '5 可以分成 3 和 2。', hint_en: '3 + 2 = 5。' };
  expect(chineseSplits.map(({ five: q_zh }) => withoutAnswerHints({ answer: '2', q_zh, ...hints })))
    .toEqual(chineseSplits.map(({ five: q_zh }) => ({ answer: '2', q_zh })));
});

it('KEEP: two parts in both translations leaves the answer hidden', { meta: { guards: ['R366.29'] } }, () => {
  const items = chineseSplits.flatMap(({ five, ten }) => [
    { answer: '2', q_zh: five, ...englishSplits[0] },
    { answer: '2', q_zh: ten, ...englishSplits[1] },
    { answer: '2', q_zh: five, ...englishSplits[2] },
  ]);
  expect(items.map(withoutAnswerHints)).toEqual(items.map(({ answer, q_zh, q_en }) => ({ answer, q_zh, q_en })));
});

it('KEEP: a real 2 in a question about two parts can still be repeated', { meta: { guards: ['R366.30'] } }, () => {
  const item = { answer: '2', q_zh: `2 个小朋友${chineseSplits[0].five}`, hint_zh: '先去掉 2 个，再看看怎么分。' };
  expect(withoutAnswerHints(item)).toEqual(item);
  const bilingual = { ...item, q_en: 'Two children split 5 into two parts. One is 3. What is the other?' };
  expect(withoutAnswerHints(bilingual)).toEqual(bilingual);
  expect(withoutAnswerHints({ ...item, hint_zh: '先看看这 2 个小朋友怎么分。' })).not.toHaveProperty('hint_zh');
});

it('KEEP: two parts still gives the answer 2 when it is in the hint', { meta: { guards: ['R366.31'] } }, () => {
  const hints = ['Split 10 into two parts.', '把 10 分成两部分。', '把 10 分成两个部分。'];
  expect(hints.map(hint => givesAnswer(hint, '2', '10 - 8 = ___'))).toEqual([true, true, true]);
});
