import { expect, it } from 'vitest';
import { ADD, SUBTRACT } from './__fixtures__/operation-questions-fixture';
import { wordOperationFits } from './question-operation';
import { spokenNumbers } from './spoken-numbers';

const value = (question: string, sign: 1 | -1) => {
  const [a = 0, b = 0] = spokenNumbers(question);
  return sign === 1 ? a + b : Math.abs(a - b);
};
const refused = (questions: readonly string[], right: 1 | -1) => questions.filter((q) => !wordOperationFits(q, value(q, right)));
const judged = (questions: readonly string[], right: 1 | -1) => questions.filter((q) => !wordOperationFits(q, value(q, right === 1 ? -1 : 1)));

it('PLAN: the right operation of 150 everyday questions is never refused', { meta: { guards: ['R367.175'] } }, () => {
  expect([SUBTRACT.length, ADD.length]).toEqual([75, 75]);
  expect([refused(SUBTRACT, -1), refused(ADD, 1)]).toEqual([[], []]);
  expect(judged(SUBTRACT, -1).length + judged(ADD, 1).length).toBeGreaterThanOrEqual(60);
});

it('PLAN: a total or a remainder the question states, or an asked beginning, does not choose the operation', { meta: { guards: ['R367.176'] } }, () => {
  const minus = ['小明一共有12个苹果，吃掉5个，还剩几个？', '一共12个，吃掉5个，还有几个？', '车上一共有12人，下去了5人，现在有几人？', 'Tom has 12 apples in all. He eats 5. How many are left?',
    '小红和小明一共有12个，小红有5个，小明有几个？', '合起来是12，一个是5，另一个是几？', '小明有5张，加上妈妈给的一共12张，妈妈给了几张？'];
  const plus = ['吃掉5个，还剩7个，原来有几个？', '飞走了5只，还剩下7只，一开始有几只？', '小明用了5张纸，剩7张，小明原来有多少张纸？', 'Tom eats 5 apples. 7 are left. How many did he have at first?', '拿走了5个，剩下7个，原来一共有几个？'];
  expect([refused(minus, -1), refused(plus, 1)]).toEqual([[], []]);
});

it('PLAN: an asked total or remainder still chooses the operation', { meta: { guards: ['R367.177'] } }, () => {
  const minus = ['小明有12个，吃掉5个，还剩几个？', '小明一共有12个苹果，吃掉5个，还剩几个？', '12个苹果拿走5个，还剩下多少个？', 'Tom has 12 apples. 5 are gone. How many are left?'];
  const plus = ['小明有12个，小红有5个，一共有几个？', '12和5合起来是几？', '12加上5是几？', 'Tom has 12 and Amy has 5. How many in all?'];
  expect([judged(minus, -1), judged(plus, 1)]).toEqual([minus, plus]);
});
