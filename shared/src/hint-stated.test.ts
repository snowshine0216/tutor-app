import { expect, it } from 'vitest';
import { givesAnswer } from './hint';

const leads = [
  '答案是', '答案为', '得数是', '结果是', '所以是', '一共是', '□里是', '就填', '填上', '填', '答案：', '得数', '所以填',
  '那就是', 'The answer is ', 'Answer: ', 'It is ', 'So it is ', 'Write ', 'You get ', '每人', '每人拿走', '每份', '还剩',
  '剩下', 'Each child can take ', 'Each gets ', 'There are ', '加起来得', '正好是',
];
const tails = [
  '', '。', ' 加油！', ' - 对吗？', '，加油', '，减一减看', '—对不对？', ' + 你真棒', ' - can you see why?', ', add it up.',
  ' 加', '减', ' 分成一份', ' × 对！', '个。', ' 个，加油！', ' 去掉了', ' 乘法哦', ' plus!', ' minus nothing', ' times you win',
];
const questions: [string, string][] = [
  ['2', '5 - 3 = □'],
  ['2', '4 - 2 = □'], ['3', '6 只鸟，飞走 3 只，还剩几只？'], ['2', '4 个苹果平均分给 2 个小朋友，每人几个？'],
  ['2', '2 children share 4 apples. How many each?'], ['5', '5 + □ = 10'], ['4', '8 - 4 = □'],
];
const repeatTails = (n: string) => [
  ...[`${n}个`, `${n} birds`].flatMap((amount) => [
    `（${amount}）`, `(${amount})`, `“${amount}”`, `「${amount}」`, `【${amount}】`, ` ${amount}`, `-${amount}`, `/${amount}`,
  ]),
  `个${n}个`, `birds${n} birds`,
];
const stated = questions.flatMap(([answer, question]) =>
  leads.flatMap((lead) => tails.map((tail) => [lead + answer + tail, answer, question] as const)));
const repeated = questions.flatMap(([answer, question]) =>
  leads.flatMap((lead) => repeatTails(answer).map((tail) => [lead + answer + tail, answer, question] as const)));
const good: [string, string, string][] = [
  ['减 2 以后，还剩几个？', '2', '4 - 2 = □'], ['4 - 2 是几？', '2', '4 - 2 = □'], ['从 4 往回数 2，到几？', '2', '4 - 2 = □'],
  ['5 加几是 10？', '5', '5 + □ = 10'], ['5 + □，再数几个到 10？', '5', '5 + □ = 10'],
  ['拿走 3 只，还剩几只？', '3', '6 只鸟，飞走 3 只，还剩几只？'],
  ['把 4 个分成 2 份，每份几个？', '2', '4 个苹果平均分给 2 个小朋友，每人几个？'],
  ['Take away 4 from 8. What is left?', '4', '8 - 4 = □'], ['4 加几等于 8？', '4', '8 - 4 = □'],
  ['5 plus what makes 10?', '5', '5 + □ = 10'], ['Start at 5 and count on to 10.', '5', '5 + □ = 10'],
];
const quoted = (hint: string) => `“${hint}”`;
const decision = ([hint, answer, question]: readonly [string, string, string]) => givesAnswer(hint, answer, question);

it('KEEP: a generated stated answer is removed for every lead, tail and question', { meta: { guards: ['R366.68'] } }, () => {
  expect(stated.filter((row) => !decision(row))).toEqual([]);
});

it('KEEP: a second mention cannot hide a generated stated answer', { meta: { guards: ['R366.74'] } }, () => {
  expect(repeated.filter((row) => !decision(row))).toEqual([]);
  expect(givesAnswer('答案是2两个。', '2', '5 - 3 = □')).toBe(true);
  expect(givesAnswer('The answer is twenty(two birds).', '20')).toBe(true);
});

it('KEEP: normalization never joins separate quantity or word tokens', { meta: { guards: ['R366.75'] } }, () => {
  expect(givesAnswer('看 2（3）。', '23')).toBe(false);
  expect(givesAnswer('看二「十」。', '20')).toBe(false);
  expect(givesAnswer('Try t“wo”.', '2')).toBe(false);
  expect(givesAnswer('算式是 1 6 + 4 = 20。', '16+4=20')).toBe(false);
});

it('KEEP: probe12 guiding hints stay, and a later stated sentence still finishes the step', { meta: { guards: ['R366.69'] } }, () => {
  expect(good.filter((row) => decision(row))).toEqual([]);
  expect(givesAnswer('Add 2. What do you get? 5.', '2', '2 children have 3 apples. How many more to make 5?')).toBe(true);
});

it('KEEP: quotation marks on a generated hint do not change the leak decision', { meta: { guards: ['R366.70'] } }, () => {
  const rows = [...stated, ...repeated, ...good];
  expect(rows.filter((row) => decision(row) !== decision([quoted(row[0]), row[1], row[2]]))).toEqual([]);
  expect(givesAnswer('去掉 “2” 个，还剩几个？', '2', '4 - 2 = □')).toBe(false);
});

const ZERO = '3 - 3 = □';
const RANK = '小兔排第几？';
const COUNT8 = '3 + □ = 8';
const SHARE2 = '4 个苹果平均分给 2 个小朋友，每人几个？';
const SHARE2_EN = '2 children share 4 apples. How many each?';
const TAKE2 = '4 - 2 = □';
const formLeaks: [string, string, string][] = [
  ['3 minus 3 is zero.', '0', ZERO], ['3 减 3 是零。', '0', ZERO], ['3 减 3 是〇。', '0', ZERO],
  ['答案是第 3。', '3', RANK], ['小兔排第 3。', '3', RANK], ['看第 3 个。', '3', RANK],
  ['Start at 3 and count on to 8.', '8', COUNT8], ['Start at 3 and count up to 8.', '8', COUNT8], ['从 3 数到 8。', '8', COUNT8],
  ['每个小朋友可以拿走 2 个。', '2', SHARE2], ['Every child can take 2.', '2', SHARE2_EN],
  ['减 2 就是答案。', '2', TAKE2], ['减 2 是答案。', '2', TAKE2], ['减 2 就对了。', '2', TAKE2],
  ['minus 2 is the answer.', '2', TAKE2], ['minus 2 is right.', '2', TAKE2],
];
const formStay: [string, string, string][] = [
  ['第1步：先看个位。', '1', '18 - 9 = □'], ['第 1 步', '1', '13 - 5 = □'], ['第1题', '1', '13 - 5 = □'],
  ['第 2 行', '2', TAKE2], ['第 2 列', '2', TAKE2], ['第 2 排', '2', TAKE2], ['第 2 页', '2', TAKE2], ['第 2 个问题', '2', TAKE2],
  ['Start at 5 and count on to 10.', '5', '5 + □ = 10'], ['每人几个？先把 4 个分成 2 份。', '2', SHARE2],
  ['去掉 2 个，还剩几个？', '2', TAKE2],
];

it('KEEP: zero, 第 N, count-to, every/each/每 and an operand named as the answer give it away', { meta: { guards: ['R366.71'] } }, () => {
  expect(formLeaks.filter((row) => !decision(row))).toEqual([]);
  expect(formStay.filter((row) => decision(row))).toEqual([]);
});
