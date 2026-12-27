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
  ['2', '4 - 2 = □'], ['3', '6 只鸟，飞走 3 只，还剩几只？'], ['2', '4 个苹果平均分给 2 个小朋友，每人几个？'],
  ['2', '2 children share 4 apples. How many each?'], ['5', '5 + □ = 10'], ['4', '8 - 4 = □'],
];
const stated = questions.flatMap(([answer, question]) =>
  leads.flatMap((lead) => tails.map((tail) => [lead + answer + tail, answer, question] as const)));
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

it('KEEP: probe12 guiding hints stay, and a later stated sentence still finishes the step', { meta: { guards: ['R366.69'] } }, () => {
  expect(good.filter((row) => decision(row))).toEqual([]);
  expect(givesAnswer('Add 2. What do you get? 5.', '2', '2 children have 3 apples. How many more to make 5?')).toBe(true);
});

it('KEEP: quotation marks on a generated hint do not change the leak decision', { meta: { guards: ['R366.70'] } }, () => {
  const rows = [...stated, ...good];
  expect(rows.filter((row) => decision(row) !== decision([quoted(row[0]), row[1], row[2]]))).toEqual([]);
  expect(givesAnswer('去掉 “2” 个，还剩几个？', '2', '4 - 2 = □')).toBe(false);
});
