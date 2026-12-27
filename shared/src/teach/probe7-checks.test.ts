import { expect, it } from 'vitest';
import { hasFalseEquation, numberStatementProblems, type TeachItem, type TeachStep } from './index';
import { givesStepAnswer } from './step-answer';

const probeGiven = [13, 8];
const probeRefused = (line: string, given: readonly number[] = probeGiven) =>
  numberStatementProblems(line, given).length > 0 || hasFalseEquation(line);
const probeBad = [
  '还剩 6 个，因为从 13 里拿走了 8 个。', '剩下的是 6，13 减去 8 嘛。', '一共有 14 只，8 只又来了 5 只。',
  '13 里面有 1 个十和 3 个一，拿走 8 个还剩 6 个。', '13 的个位是 3，13 拿走 8 还剩 6 个。',
  '十位上是 1，个位上是 3，拿走 8 个还剩 7 个。', 'There are 6 left when you take 8 from 13.',
  '6 birds are left after 8 of 13 fly away.', '有 13 只鸟，飞走了 8 只，还剩 6 只。',
  '树上还有 6 只，飞走了 8 只，原来 13 只。', '13 个拿掉 8 个，就是 6 个。', '十三个苹果吃了八个，还剩六个。',
  '13 朵花，送走 8 朵，还有 4 朵。', '8 块糖，又买了 5 块，一共 12 块。', '2 个十是 30。',
  '5 个一和 1 个十是 14。', '13 里有 1 个十和 5 个一。',
];
const probeGood: Array<[string, number[]?]> = [
  ['还剩 5 个，因为从 13 里拿走了 8 个。'], ['13 里面有 1 个十和 3 个一，先从十里拿。'],
  ['有 13 只鸟，飞走了 8 只，还剩 5 只。'], ['十三个苹果吃了八个，还剩五个。'],
  ['8 块糖，又买了 5 块，一共 13 块。'], ['6 birds are left after 7 of 13 fly away.'],
  ['5 个一和 1 个十是 15。'], ['13 里有 1 个十和 3 个一。'], ['8 和 5 合起来是 13。'],
  ['伸出 8 根手指，再伸出 2 根。'], ['先数 8 个，再往后数 5 个。'], ['钟面上短针指着 3，长针指着 12。'],
  ['小红有 10 块，小蓝有 4 块。', [10, 4]], ['小红有 10 块，给小蓝 3 块，两人都有 7 块。', [10, 4]],
  ['从 10 里拿走 8，还剩 2。'], ['你说的 6 比 5 多 1。'], ['8 离 10 还差 2。'],
  ['Put 8 dots, then add 5 dots.'], ['You said 6. Let us count again.'],
];

it('PLAN: a result number is checked wherever it stands, and a restatement needs given with no action before it', { meta: { guards: ['R370.1'] } }, () => {
  expect(probeBad.filter((line) => !probeRefused(line))).toEqual([]);
  expect(probeGood.filter(([line, given]) => probeRefused(line, given ?? probeGiven))).toEqual([]);
  expect(probeRefused('13 只鸟飞走 5 只，还有 13 只')).toBe(true);
  expect(probeRefused('还剩 5 个，因为从 13 里拿走了 8 个。')).toBe(false);
  expect(probeRefused('There are 6 left when you take 8 from 13.')).toBe(true);
  expect(probeRefused('6 birds are left after 8 of 13 fly away.')).toBe(true);
  expect(probeRefused('树上还有 6 只，飞走了 8 只，原来 13 只。')).toBe(true);
});

it('PLAN: place value excuses only its own clause, and the other clauses use those numbers as context', { meta: { guards: ['R370.2'] } }, () => {
  expect(probeRefused('13 里面有 1 个十和 3 个一，拿走 8 个还剩 6 个。')).toBe(true);
  expect(probeRefused('十位上是 1，个位上是 3，拿走 8 个还剩 7 个。')).toBe(true);
  expect(probeRefused('13 里面有 1 个十和 3 个一，拿走 8 个还剩 5 个。')).toBe(false);
  expect(probeRefused('十位上是 1，个位上是 3，拿走 8 个还剩 5 个。')).toBe(false);
  expect(probeRefused('5 个一和 1 个十是 15。')).toBe(false);
  expect(probeRefused('5 个一和 1 个十是 14。')).toBe(true);
});

const leakItem: TeachItem = { id: 'x', kind: 'math_en', question: 'Mia has 7 pears. Leo gives her 6 more. How many pears now?',
  studentAnswer: '12', correctAnswer: '13', check: { kind: 'arith', expr: '7+6' } };
const leakStep: TeachStep = { goal: '', question: '变多还是变少？', hint: '多给还是拿走？', together: '',
  check: { kind: 'accepted', accepted: ['变多'], wrong: ['变少'] } };
const leakCalc: TeachStep = { ...leakStep, question: '7 加几是 10？', check: { kind: 'calc', expr: '10-7', expected: 3 } };

it('PLAN: a look-at-the-word clue is safe only when the whole line is that pointer', { meta: { guards: ['R370.3'] } }, () => {
  const leak: Array<[string, TeachStep]> = [
    ['看 more 这个词，梨就变多了。', leakStep], ['看看 more 这个词，它的意思是变多。', leakStep],
    ["Look at the word 'more', it means 变多.", leakStep], ['看看 more 这个词，要拿 3 个。', leakCalc],
    ['她有没有变多？变多。', leakStep], ['是不是变多，变多了。', leakStep],
  ];
  const safe: Array<[string, TeachStep]> = [
    ['看看题里的 more 这个词。', leakStep], ["Look at the word 'more' in the question.", leakStep],
    ['看看 gives 和 more 这两个词。', leakStep], ['看看 7 离 10 还差多少。', leakCalc],
  ];
  expect(leak.filter(([line, step]) => !givesStepAnswer(line, step, leakItem)).map(([line]) => line)).toEqual([]);
  expect(safe.filter(([line, step]) => givesStepAnswer(line, step, leakItem)).map(([line]) => line)).toEqual([]);
});
