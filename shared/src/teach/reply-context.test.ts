import { expect, it } from 'vitest';
import { readChildUtterance } from './parse-child';
import { replyGroups } from './child-replies.data';
import type { TeachItem, TeachStep } from './types';

const base = replyGroups.find(({ label }) => label === 'yes')!;
const accepted = (question: string, ...answers: string[]): TeachStep =>
  ({ ...base.step, question, check: { kind: 'accepted', accepted: answers } });

it('STEP: ordinary framing keeps the whole answer and each nonempty remainder', { meta: { guards: ['R367.48'] } }, () => {
  for (const text of ['嗯，是的', '我觉得是', '肯定是']) {
    expect(readChildUtterance(text, base.step, base.item), text).toMatchObject({ match: 'step' });
  }
  const step = { ...accepted('怎么说？', '是', '是我写的'),
    check: { kind: 'accepted' as const, accepted: ['是', '是我写的'], wrong: ['我写的'] } };
  expect(readChildUtterance('是我写的', step, base.item)).toMatchObject({ match: 'step', value: '是我写的' });
});

it('STEP: reads totals and worksheet quantities as whole numeric replies', { meta: { guards: ['R367.49'] } }, () => {
  const cases = ['一共3个', '合起来是三颗星星', '得3', '有3只鸭子', '还有三颗星星', '那就是3个梨',
    '答案是3', '那个，3', '老师，3', 'It’s three', '3个梨'];
  const item: TeachItem = { ...base.item, kind: 'math_zh', question: '鸭子、星星和梨各有几个？', correctAnswer: '7' };
  const step = { ...base.step, question: '还剩几个？', check: { kind: 'calc' as const, expr: '7-4', expected: 3 } };
  for (const text of cases) expect(readChildUtterance(text, step, item), text).toMatchObject({ match: 'step' });
  for (const text of ['没有', '没了']) expect(readChildUtterance(text, step, item), text).toMatchObject({ match: 'wrong', value: '0' });
  for (const text of ['有3只鸭子和2个梨', '不是3个梨', '3只不见了', '3个石头']) {
    expect(readChildUtterance(text, step, item), text).toMatchObject({ kind: 'unclear' });
  }
  const split = { ...step, question: '13 分成 10 和几？', check: { ...step.check, expr: '13-10' } };
  expect(readChildUtterance('10 and 3', split, item)).toMatchObject({ match: 'step' });
});

it('STEP: a short contextual clause may contain one unambiguous accepted answer', { meta: { guards: ['R367.50'] } }, () => {
  const cases = [
    ['小鸟变多了还是变少了？', '变少了', '小鸟变少了'],
    ['要用加法还是减法？', '减法', '要用减法'],
    ['Tom 有一个还是很多？', '一个', '只有一个'],
    ['左边是什么字？', '木', '左边是木'],
    ['3 够减 8 吗？', '不够', '不能减', '减不了', '不够呀老师'],
  ];
  for (const [q, a, ...replies] of cases) {
    for (const text of replies) expect(readChildUtterance(text, accepted(q!, a!), base.item), text).toMatchObject({ match: 'step' });
  }
  const step = accepted('左边是木还是火？', '木');
  for (const text of ['左边不是木', '左边是木还是火', '左边是木火', '右边是木']) {
    expect(readChildUtterance(text, step, base.item), text).toMatchObject({ kind: 'unclear' });
  }
});

it('STEP: an enough-to-subtract answer may give a verified comparison as its reason', { meta: { guards: ['R367.67'] } }, () => {
  const step = accepted('3 够减 8 吗？', '不够');
  for (const text of ['不够，3比8小', '3减8不够', '不够，因为3比8小']) {
    expect(readChildUtterance(text, step, base.item), text).toMatchObject({ match: 'step' });
  }
  for (const text of ['不够，3比8大', '不够，4比9小', '3减8不够，或者只能减2']) {
    expect(readChildUtterance(text, step, base.item), text).toMatchObject({ kind: 'unclear' });
  }
});

it('STEP: a number with the wrong unit cannot pass a tone answer', { meta: { guards: ['R367.71'] } }, () => {
  const step = accepted('“弟”是第几声？', '第四声', '四声');
  expect(readChildUtterance('四个', step, base.item)).toMatchObject({ kind: 'unclear' });
  expect(readChildUtterance('4声', step, base.item)).toMatchObject({ match: 'step' });
});

it('STEP: worksheet nouns and contextual wording extend beyond the original examples', { meta: { guards: ['R367.76'] } }, () => {
  const numericItem = { ...base.item, kind: 'math_zh' as const, question: '牛棚里有牛，还有羊，数一数。', correctAnswer: '5' };
  const step = accepted('还剩几头牛？', '3');
  expect(readChildUtterance('三头牛', step, numericItem)).toMatchObject({ match: 'step' });
  const story = { ...accepted('鸟变多了还是变少了？', '变少了'), check: { kind: 'accepted' as const, accepted: ['变少了'], wrong: ['变多了'] } };
  expect(readChildUtterance('鸟少了', story, base.item)).toMatchObject({ match: 'step' });
  const operation = { ...accepted('该加法还是减法？', '减法'), check: { kind: 'accepted' as const, accepted: ['减法'], wrong: ['加法'] } };
  expect(readChildUtterance('加减法', operation, base.item)).toMatchObject({ kind: 'unclear' });
});

it('STEP: an exact accepted phrase cannot override a false equation', { meta: { guards: ['R367.78'] } }, () => {
  const item: TeachItem = { ...base.item, kind: 'math_zh', question: '13 − 8 = □', correctAnswer: '5' };
  const step = accepted('还剩几个？', '2 + 2 = 5', '2');
  expect(readChildUtterance('2 + 2 = 5', step, item)).toMatchObject({ kind: 'unclear' });
  expect(readChildUtterance('10 − 8 = 2', step, item)).toMatchObject({ match: 'step' });
});
