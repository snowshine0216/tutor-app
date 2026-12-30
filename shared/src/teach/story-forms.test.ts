import { expect, it } from 'vitest';
import { wordOperationFits } from './question-operation';

const loses = ['吃掉8颗', '吃了8颗', '又吃掉了8颗', '他吃掉8颗', '弄丢了8颗', '卖掉8颗', '用掉8颗'];
const gains = ['又买了8颗', '又买来8颗', '他又捡到8颗', '又得到8颗', '又来了8颗'];
const starts = ['小明有10颗糖', '小明原来有10颗糖', '盒子里有10颗糖', '有10颗糖'];
const asks = ['现在有几颗糖？', '现在还有几颗？', '现在有多少颗糖？'];
const told = (changes: readonly string[]) => starts.flatMap((start) => changes.flatMap((change) => asks.map((ask) => `${start}，${change}，${ask}`)));
const only = (questions: readonly string[], right: number, wrong: number) => questions.filter((q) => !wordOperationFits(q, right) || wordOperationFits(q, wrong));

it('PLAN: the plainest story, some go or come and how many now, is always judged and judged right', { meta: { guards: ['R367.184'] } }, () => {
  const english = (did: string) => `Tom has 10 apples. He ${did} 8. How many apples does he have now?`;
  expect(only([...told(loses), '小明有10颗糖，吃掉8颗，小明现在有几颗糖？', '树上有10只鸟，飞走了8只，现在有几只？', ...['eats', 'loses', 'gives away'].map(english)], 2, 18)).toEqual([]);
  expect(only([...told(gains), '停车场有10辆车，又开来8辆，现在有几辆车？', '树上有10只鸟，又飞来8只，树上现在有几只鸟？', ...['buys', 'finds', 'gets'].map(english)], 18, 2)).toEqual([]);
});

it('PLAN: a story with anything more in it is not read as the plainest one', { meta: { guards: ['R367.185'] } }, () => {
  const more = ['小明有10颗糖，吃掉8颗，又都要回来了，现在有几颗？', '小明有10颗糖，从盒子里拿走了8颗，小明现在有几颗糖？', '小明有10元，买了8元的本子，小明现在有几元？',
    '小明有10颗糖，吃掉8颗，小红现在有几颗糖？', '盒子里有10颗糖，小明又吃掉8颗，小明现在有几颗糖？', 'Tom has 10 cents. He gets 8 cents. How many does Amy have now?'];
  expect(more.filter((q) => !wordOperationFits(q, 18) || !wordOperationFits(q, 2))).toEqual([]);
});
