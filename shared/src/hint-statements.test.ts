import { expect, it } from 'vitest';
import { givesAnswer, withoutAnswerHints } from './hint';

const equalShares = { answer: '2', q_zh: '把 4 个苹果分成两份，每份几个？', q_en: 'Split 4 apples into two equal-sized groups. How many in each?' };
const leftover = 'Four birds. Two fly away. How many are left?';
const repetitions = 'What is the number of times you add 3 to get 6?';
const steps = '要算两步，先算什么？';
const leakQuestions = [
  '把 4 个苹果平均分给 2 个小朋友，每人几个？', '2 children share 4 apples. How many does each get?',
  'Start with 2 pairs. What is half of the total?', 'Share 4 apples equally. 2 children get a share. How many in each share?',
  '4 take away 2 leaves □.', '●●●● 去掉 ●●，剩下几个？',
];
const leakHints = [
  'The answer was two.', 'It equals two.', 'Every child gets 2.', 'That makes exactly two.',
  'Taking some away leaves two.', 'Two are left.', 'Two counters remain.', 'The bags have just two apiece.',
  '每堆是两个。', '盒里有两颗。', '相减得二。', '合起来等于 2。', '剩下两只。', '算完还剩 2。',
  '4－2＝2。', '想一想，袋里还剩二颗，对吗？', 'How many did you get? It comes to two.',
  'If each box has exactly two, what should we write?', 'What makes it easier? Each child gets two.',
  'What you get is two.', 'What remains is two.', 'Two birds are still left.',
  'Is the answer two?', 'Is it 2?', 'Two.',
  '每人 2 个。', '每人分到 2 个。', '每份就放 2 个。', '每人拿 2 个就一样多。', '分完每人手里 2 个。',
  '变成 2 个。', '答案：2', '就 2 个。', '所以每人两个。', '两个两个刚好分完，每人两个。', '一人两个。',
  '够 2 个。', '应该写 2。', '写 2 吧。', '选 2。', '正好 2 个。',
  'Two each.', 'Each child receives two.', 'Two for each child.', 'So, two.', 'You should write 2.',
  'They share and each takes 2.', 'Answer: 2', 'Everyone ends up with two.', 'It turns into two.',
  'One child holds two apples.', 'Choose 2.', 'Try 2.', '2 + 2 = 4, so each child: 2.',
  '4 除以 2 是 2。', '4 can be 2 and 2.', '4 可以分成 2 和 2。',
  '横线上写二。', '圈出数字 2。', '小明手里两颗。', '数一数：二。', '分到最后一袋两颗。',
  '答案框里只写两个。', '最后只用 2 个盒子。', '还要补上两颗才一样多。',
  'On the line, put two.', 'Circle the numeral 2.', 'Two in the last bag.', 'Your blank takes a 2.',
  'The last box gets two stickers.', 'Mark the option with 2.', 'Set out two for each person.', 'You end with two.',
  '加起来 2 个。', '减完 2 个。', '分成两份，每份 2 个。', '减 2 剩 2。', '凑到 2 个。',
  '加 1 再加 1，合计 2。', '除完一共两个。', '合并后只留两颗。', '数到二就停。',
  'Add up to two.', '4 minus 2 leaves 2.', 'Subtract to get two.', 'Count back to two.',
  'Split them into groups of two.', 'They add to two.', 'Add 1 and 1. Total: 2.', 'Dividing gives you two.',
  '加到 2。', '减到 2。', 'groups of 2.', 'Add up 2.', '减完了 2。', '加上去 2。',
  'Take away 2. Two each.', '去掉 ●●，剩下 ●●。', 'Subtract 2. Add 2. Take away 2.',
  'Split that into two equal parts. Two in each.', '4 − 2 = 2。', '先减 2，再填 2。',
  'Each child gets two parts. Add or subtract?', '每人两部分。用加还是减？',
  'How many are left? Two parts for each. Add or subtract?',
  '把得数写成两个。', '空格里就是二。', '最后每盘放两颗。', '请填数字二。',
  'Write the missing number: two.', 'The box should hold two.', 'Fill in two.', 'Leave two on the plate.',
];
const guided = [
  ['4 take away 2 leaves □.', 'Take away two, then count what is left.'],
  ['4 take away 2 leaves □.', '先减 2，得多少？'],
  ['四个去掉两个，还剩几个？', '去掉 2 个，再数一数。'],
  ['●●●● 去掉 ●●，剩下几个？', 'Taking away means fewer, so count back 2 from 4.'],
  ['4 − 2 = □', '几减 2 等于剩下的数？'],
  ['4 − 2 = □', '4 − 2 = 多少？'],
  ['4 − 2 = □', 'After you subtract 2, how many are left?'],
  ['4 − 2 = □', 'What is 2 less than 4?'],
  ['□ + 2 = 4', '一共 4 个，去掉 2 个，还剩几个？'],
  ['18 - 9 = □', '破十法：10减9得几？再加8。'],
];
const namedNotOperand = [
  ['2 children share 4 apples. How many in each share?', 'What can you do with two children and four apples?'],
  ['2 children share 4 apples. How many in each share?', 'Which are the two children?'],
  ['2 children share 4 apples. How many in each share?', 'What are the names of the two children?'],
  ['●●●● 去掉 ●●，剩下几个？', '●●是你要去掉的吗？'],
  ['4 − 2 = □', 'Which pile has two to take away?'],
  ['4 − 2 = □', '哪堆有 2 颗可以拿走？'],
];

it('KEEP: stating the size of each share gives away the answer in either language', { meta: { guards: ['R366.49'] } }, () => {
  expect(withoutAnswerHints({ ...equalShares, hint_zh: '每份有 2 个。', hint_en: 'Each group has two.' })).toEqual(equalShares);
  expect(givesAnswer('The answer is two.', '2', leftover)).toBe(true);
});

it('KEEP: stating a number is a leak even when the question shows it', { meta: { guards: ['R366.50'] } }, () => {
  const kept = leakQuestions.flatMap((question) => leakHints.filter((hint) => !givesAnswer(hint, '2', question)));
  expect(kept).toEqual([]);
});

it('KEEP: guiding questions and instructions can repeat an operand', { meta: { guards: ['R366.51'] } }, () => {
  expect(guided.filter(([question, hint]) => givesAnswer(hint, '2', question))).toEqual([]);
  expect(namedNotOperand.filter(([question, hint]) => !givesAnswer(hint, '2', question))).toEqual([]);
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
  const hint = '去掉 2 颗。';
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

const otherRole = '2 个小朋友有 3 个苹果，还要几个才有 5 个？';
const otherRoleEn = '2 children have 3 apples. How many more to have 5?';
const finished = [
  [otherRole, '3 加 2 就是 5。'],
  [otherRole, '3 加 2 是 5。'],
  [otherRole, '3 + 2 = 5'],
  [otherRole, '3 加 2 得 5。'],
  [otherRole, '3 加 2 等于 5。'],
  [otherRole, '加上 2 就有 5 个。'],
  [otherRole, '3 加 2 凑成 5。'],
  [otherRole, '5 减 2 剩 3。'],
  [otherRoleEn, '3 plus 2 makes 5.'],
  [otherRoleEn, '3 plus 2 is 5.'],
  [otherRoleEn, '3 + 2 = 5'],
  [otherRoleEn, '3 plus 2 equals 5.'],
  [otherRoleEn, '3 plus 2 gives 5.'],
  [otherRoleEn, 'Add 2 and you get 5.'],
  [otherRoleEn, '5 minus 2 leaves 3.'],
  [otherRoleEn, '3 plus 2 are 5.'],
  [otherRole, '5 = 3 + 2'],
  [otherRole, '加上 2 就够 5。'],
  [otherRole, '3 加 2 正好 5。'],
  [otherRole, '从 5 拿走 2 剩下 3。'],
  [otherRole, '去掉 ●● 剩下 ●●●。'],
  [otherRoleEn, '5 is 3 plus 2.'],
  [otherRoleEn, 'If you add 2 you have 5.'],
  [otherRoleEn, '3 plus 2 will be 5.'],
  [otherRoleEn, '3 plus 2 comes to 5.'],
  [otherRoleEn, 'plus 2 to reach 5.'],
  [otherRole, '加上 2 就能到 5。'],
  [otherRole, '3 + 2 → 5'],
  [otherRoleEn, 'add 2 to arrive at 5.'],
  [otherRoleEn, '3 plus 2 adds up to 5.'],
];
const unfinished = [
  ['18 - 9 = □', '9', '10减9得几？再加8'],
  ['4 − 2 = □', '2', '4 − 2 = 多少？'],
  ['4 − 2 = □', '2', '4 减 2 等于几'],
  ['4 take away 2 leaves □.', '2', '4 in all, take away 2 — how many are left?'],
];

it('KEEP: a finished calculation gives the answer away even when the operand is the answer', { meta: { guards: ['R366.55'] } }, () => {
  expect(finished.filter(([question, hint]) => !givesAnswer(hint, '2', question))).toEqual([]);
  expect(unfinished.filter(([question, answer, hint]) => givesAnswer(hint, answer, question))).toEqual([]);
});

const extraFinished = [
  '3 plus 2 gives you 5.', '5 take away 2 leaves you 3.', '3 plus 2 gets you 5.', '3 plus 2 is equal to 5.',
  '3 加 2 共 5 个。', '3 加 2 变 5。', '3 加 2 等于：5。', '3 plus 2 then lands on 5.', 'Add 2 and you will have 5.',
  'If you add 2 you now hold 5.', '3 加 2 就能得到 5。', '加上 2 以后就有 5 个。', '3 加上 2 正好得到 5。',
  '5 减去 2 还剩下 3。', '从 3 往后数 2 下就能到 5。', 'Add 2. Now there are 5.',
  'Add 2. Then you have 5 apples in all now.', 'makes 5: add 2', '3 加 2 → 得到 5。', '3 + 2 — then 5.',
];

it('KEEP: a later number in the same sentence finishes a calculation even with extra words', { meta: { guards: ['R366.56'] } }, () => {
  const kept = [otherRole, otherRoleEn].flatMap((question) => extraFinished.filter((hint) => !givesAnswer(hint, '2', question)));
  expect(kept).toEqual([]);
});

it('KEEP: an unfinished step still keeps a later operand, a start, or a question', { meta: { guards: ['R366.57'] } }, () => {
  expect(guided.filter(([question, hint]) => givesAnswer(hint, '2', question))).toEqual([]);
  expect(unfinished.filter(([question, answer, hint]) => givesAnswer(hint, answer, question))).toEqual([]);
  const kept = [
    ['先算10减7得几，再把个位的4加上去。', '7', '算一算：14 - 7 = □'], ['then add the 4 ones.', '7', '14 - 7 = □'],
    ['count back 2 from 4.', '2', '●●●● 去掉 ●●，剩下几个？'], ['take 2 from 4.', '2', '4 take away 2 leaves □.'],
    ['What is 2 less than 4?', '2', '4 − 2 = □'], ['Use make-10: what is 10 minus 9? Then add 8.', '9', '18 - 9 = □'],
  ] as const;
  expect(kept.filter(([hint, answer, question]) => givesAnswer(hint, answer, question))).toEqual([]);
});

it('KEEP: a quoted question word is not the answer unless it is written as the answer', { meta: { guards: ['R366.58'] } }, () => {
  const q = '十七写作 (        )';
  const quoted = ['先看“十七”的第一个字是什么？', '先看「十七」的第一个字是什么？', '先看"十七"的第一个字是什么？', "先看'十七'的第一个字是什么？"];
  expect(quoted.filter((hint) => givesAnswer(hint, '17', q))).toEqual([]);
  expect(['“17”', '写作“17”', '“十七”就是 17', '答案是“十七”'].filter((hint) => !givesAnswer(hint, '17', q))).toEqual([]);
});

it('KEEP: a split or 乘以 step still treats the answer as an operand', { meta: { guards: ['R366.59'] } }, () => {
  const kept = [
    ['split 8 into 6 and how many', '8', '8 + 1 = □'], ['split 8 into 6 and how many', '6', '6 + 2 = □'],
    ['into two equal parts', '2', '4 ÷ 2 = □'], ['分成两份', '2', '□ + 2 = 4'],
    ['把 8 分成 6 和几', '6', '6 + 2 = □'], ['把 8 分成 6 和几', '8', '8 + 1 = □'],
    ['4 乘以 2 等于几？', '2', '4 × 2 = □'], ['先算 2 乘以 4。', '2', '2 × 4 = □'],
  ] as const;
  expect(kept.filter(([hint, answer, question]) => givesAnswer(hint, answer, question))).toEqual([]);
});
