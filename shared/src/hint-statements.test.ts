import { expect, it } from 'vitest';
import { givesAnswer, withoutAnswerHints } from './hint';

const equalShares = {
  answer: '2',
  q_zh: '把 4 个苹果分成两份，每份几个？',
  q_en: 'Split 4 apples into two equal-sized groups. How many in each?',
};
const leftover = 'Four birds. Two fly away. How many are left?';
const repetitions = 'What is the number of times you add 3 to get 6?';
const steps = '要算两步，先算什么？';

it('KEEP: stating the size of each share gives away the answer in either language', { meta: { guards: ['R366.49'] } }, () => {
  expect(withoutAnswerHints({ ...equalShares, hint_zh: '每份有 2 个。', hint_en: 'Each group has two.' })).toEqual(equalShares);
  expect(givesAnswer('The answer is two.', '2', leftover)).toBe(true);
});

it('KEEP: stating a number is a leak even when the question shows it', { meta: { guards: ['R366.50'] } }, () => {
  const questions = [
    'Start with 2 pairs. What is half of the total?',
    'Share 4 apples equally. 2 children get a share. How many in each share?',
    '4 take away 2 leaves □.',
    '●●●● 去掉 ●●，剩下几个？',
  ];
  const hints = [
    'The answer was two.', 'It equals two.', 'Every child gets 2.', 'That makes exactly two.',
    'Taking some away leaves two.', 'Two are left.', 'Two counters remain.', 'The bags have just two apiece.',
    '每堆是两个。', '盒里有两颗。', '相减得二。', '合起来等于 2。', '剩下两只。', '算完还剩 2。',
    '4－2＝2。', '想一想，袋里还剩二颗，对吗？', 'How many did you get? It comes to two.',
    'If each box has exactly two, what should we write?', 'What makes it easier? Each child gets two.',
    'What you get is two.', 'What remains is two.', 'Two birds are still left.',
    'Is the answer two?', 'Is it 2?', 'Two.',
  ];
  const cases = questions.flatMap((question) => hints.map((hint) => ({ question, hint })));
  expect(cases.filter(({ question, hint }) => !givesAnswer(hint, '2', question))).toEqual([]);
});

it('KEEP: guiding questions and instructions can repeat an operand', { meta: { guards: ['R366.51'] } }, () => {
  const cases = [
    ['4 take away 2 leaves □.', 'Take away two, then count what is left.'],
    ['4 take away 2 leaves □.', '先减 2，得多少？'],
    ['四个去掉两个，还剩几个？', '去掉 2 个，再数一数。'],
    ['2 children share 4 apples. How many in each share?', 'What can you do with two children and four apples?'],
    ['2 children share 4 apples. How many in each share?', 'Which are the two children?'],
    ['2 children share 4 apples. How many in each share?', 'What are the names of the two children?'],
    ['●●●● 去掉 ●●，剩下几个？', '●●是你要去掉的吗？'],
    ['4 − 2 = □', '几减 2 等于剩下的数？'],
    ['4 − 2 = □', '4 − 2 = 多少？'],
    ['4 − 2 = □', 'After you subtract 2, how many are left?'],
    ['4 − 2 = □', 'What is 2 less than 4?'],
    ['4 − 2 = □', 'Which pile has two to take away?'],
    ['4 − 2 = □', '哪堆有 2 颗可以拿走？'],
  ];
  expect(cases.filter(([question, hint]) => givesAnswer(hint, '2', question))).toEqual([]);
});

const partCounts = [
  'Split 5 into two equal-sized groups.',
  'Make two neat little round piles with 5 stones.',
  'Make two small, tidy piles with 5 stones.',
  'Cut 5 metres into two roughly equal shares.',
  'Make two neat and tidy piles with 5 stones.',
  '把 5 张纸分成两份给小朋友。每份几张？',
  '把 5 张纸分成两大摞厚厚的纸堆。',
];
const partOperands = [
  'Start with 2 marbles. Groups are shown below.',
  'Add 2 to 3 groups of marbles.',
  '先拿 2 颗。组里的珠子要怎么分？',
  '先拿 2 颗给 3 组同学。',
  '先拿 2 颗；把珠子分组。',
  '先给 2 个孩子分组。',
];

it('KEEP: descriptions of parts can vary without hiding separate operands', { meta: { guards: ['R366.52'] } }, () => {
  const hint = '先拿 2 颗。';
  expect.soft(partCounts.filter((q) => !givesAnswer(hint, '2', q))).toEqual([]);
  expect(partOperands.filter((q) => givesAnswer(hint, '2', q))).toEqual([]);
});

it('KEEP: repetition wording ends the steps exception even with the same operand', { meta: { guards: ['R366.53'] } }, () => {
  const questions = [
    repetitions, 'How often do you add 3 to get 6?', 'Find the number of steps from 3 to 5.',
    'What number of times must you add 2 to get 4?', '每次加 2，从 0 加到 4 要算几次？',
  ];
  expect(questions.filter((q) => !givesAnswer(steps, '2', q))).toEqual([]);
  expect(givesAnswer(steps, '2', 'Add 3 and 4, then take away 5.')).toBe(false);
});
