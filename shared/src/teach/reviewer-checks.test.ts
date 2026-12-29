import { expect, it } from 'vitest';
import { assertsOnePrintedOption, statesOnlyWorksheetKey } from './final-answer';
import { planProblems, type TeachItem, type TeachPlan, type TeachStep } from './index';

const calc = (expr: string, expected: number) => ({ kind: 'calc' as const, expr, expected });
const choice = (accepted: string[], wrong: string[]) => ({ kind: 'accepted' as const, accepted, wrong });
const step = (question: string, check: TeachStep['check'], together: string, more: Partial<TeachStep> = {}): TeachStep =>
  ({ goal: '看线索', question, hint: question, check, hintCheck: check, together, ...more });
const planOf = (steps: TeachStep[], closingQuestion = '你先做了什么？'): TeachPlan =>
  ({ steps, noteFits: false, noteId: null, closingQuestion });

const minus: TeachItem = { id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5',
  check: { kind: 'arith', expr: '13-8' } };
const first = step('3 够减 8 吗？', choice(['不够'], ['够']), '不够减。',
  { hint: '3 比 8 大还是小？', hintCheck: choice(['小'], ['大']) });
const last = step('13 减 8 等于几？', calc('13-8', 5), '2 + 3 = 5。',
  { hint: '2 加 3 是多少？', hintCheck: calc('2+3', 5) });
const base = planOf([first, last]);
const withStep = (change: Partial<TeachStep>, hint = false): TeachPlan =>
  planOf([{ ...first, ...(hint ? { hint: change.question, hintCheck: change.check } : change) }, last]);
const refused = (plan: TeachPlan, item: TeachItem, mark: RegExp) =>
  planProblems(plan, item).some((problem) => mark.test(problem));

const pairs = [[10, 8], [9, 4], [14, 6], [11, 3]] as const;
const takeAway = [
  (a: number, b: number) => `${a} 拿掉 ${b} 还剩多少？`,
  (a: number, b: number) => `${a} 去掉 ${b} 是几？`,
  (a: number, b: number) => `${a}个苹果吃掉${b}个，还剩几个？`,
  (a: number, b: number) => `How many are left from ${a} take away ${b}?`,
  (a: number, b: number) => `How many left if we take away ${b} from ${a}?`,
];
const plus = [
  (a: number, b: number) => `${a} 加上 ${b} 一共是几？`,
  (a: number, b: number) => `${a} plus ${b} in all?`,
];
const takeRows = (wrong: boolean) => pairs.flatMap(([a, b]) => takeAway.map((say) =>
  ({ q: say(a, b), expr: wrong ? `${a}+${b}` : `${a}-${b}`, expected: wrong ? a + b : a - b })));
const plusRows = (wrong: boolean) => pairs.flatMap(([a, b]) => plus.map((say) =>
  ({ q: say(a, b), expr: wrong ? `${a}-${b}` : `${a}+${b}`, expected: wrong ? a - b : a + b })));

it('PLAN: a step check must follow the operation the question words name', { meta: { guards: ['R367.155'] } }, () => {
  const bare = [{ q: '还剩多少？', expr: '13+8', expected: 21 }, { q: 'How many are left?', expr: '13+8', expected: 21 }];
  const bad = [...takeRows(true), ...plusRows(true), ...bare].filter((row) =>
    !refused(withStep({ question: row.q, check: calc(row.expr, row.expected) }), minus, /step 1 check.*question/));
  const badHint = [...takeRows(true), ...bare].filter((row) =>
    !refused(withStep({ question: row.q, check: calc(row.expr, row.expected) }, true), minus, /hint check.*question/));
  const good = [...takeRows(false), ...plusRows(false),
    { q: '8 再加几就凑成 10？', expr: '10-8', expected: 2 },
    { q: '从 7 数到 10，要数几个？', expr: '10-7', expected: 3 },
    { q: '还剩多少？', expr: '13-8', expected: 5 },
    { q: 'How many are left?', expr: '13-8', expected: 5 },
  ].filter((row) => refused(withStep({ question: row.q, check: calc(row.expr, row.expected) }), minus, /check.*question/));
  expect({ bad, badHint, good }).toEqual({ bad: [], badHint: [], good: [] });
});

const keys = [5, 8, 13] as const;
const wrongOf = (key: number) => key + 1;
const mathOf = (key: number): TeachItem => ({ ...minus, correctAnswer: String(key), check: { kind: 'arith', expr: `20-${20 - key}` } });
const badMathLines = (key: number) => [
  `2加3等于${key}，所以填${wrongOf(key)}。`, `答案是${key}，也可以是${wrongOf(key)}。`,
  `写 ${wrongOf(key)}。`, `或者 ${wrongOf(key)}。`, `不要填${wrongOf(key)}。`, `不是${key}。`,
];
const goodMathLines = (key: number) => [`2 加 3 等于 ${key}，所以 13 - 8 = ${key}。`, `答案是 ${key}。`, `填 ${key}。`, `Write ${key}.`];

it('PLAN: a final demonstration may offer only the key and may not deny it', { meta: { guards: ['R367.156'] } }, () => {
  const isItem: TeachItem = { id: 'e', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'],
    studentAnswer: 'are', correctAnswer: 'is' };
  const bad = keys.flatMap((key) => badMathLines(key).filter((line) => statesOnlyWorksheetKey(line, mathOf(key))));
  const good = keys.flatMap((key) => goodMathLines(key).filter((line) => !statesOnlyWorksheetKey(line, mathOf(key))));
  expect(bad).toEqual([]);
  expect(good).toEqual([]);
  expect(statesOnlyWorksheetKey('不要用“is”。', isItem)).toBe(false);
  expect(statesOnlyWorksheetKey('Dont use is.', isItem)).toBe(false);
  expect(statesOnlyWorksheetKey('不是 is。', isItem)).toBe(false);
  expect(statesOnlyWorksheetKey('Never use is.', isItem)).toBe(false);
  expect(statesOnlyWorksheetKey('We can say is.', isItem)).toBe(true);
  expect(statesOnlyWorksheetKey('Use is.', isItem)).toBe(true);
});

const optionItems: TeachItem[] = [
  { id: 'e-is', kind: 'english', question: 'Tom ___ happy. (am / is / are)', options: ['am', 'is', 'are'], studentAnswer: 'are', correctAnswer: 'is' },
  { id: 'e-an', kind: 'english', question: 'I see ___ apple. (a / an)', options: ['a', 'an'], studentAnswer: 'a', correctAnswer: 'an' },
  { id: 'e-his', kind: 'english', question: '___ book is red. (His / Her)', options: ['His', 'Her'], studentAnswer: 'Her', correctAnswer: 'His' },
  { id: 'e-big', kind: 'english', question: 'The elephant is ___. (big / small)', options: ['big', 'small'], studentAnswer: 'small', correctAnswer: 'big' },
  { id: 'c-hui', kind: 'chinese', question: '填合适的词（会 / 不会）。', options: ['会', '不会'], studentAnswer: '会', correctAnswer: '不会' },
  { id: 'c-di', kind: 'chinese', question: '弟弟（dī / dì），选正确的拼音。', options: ['dī', 'dì'], studentAnswer: 'dī', correctAnswer: 'dì' },
];
const candidate = (item: TeachItem, key: string) => [
  `Tom needs ${key} here, yes?`, `Tom needs ${key} here, okay?`, `Does ${key} fit here?`, `Can ${key} go here?`,
  `Tom 后面用 ${key} 可以吗？`, `这里填 ${key} 吗？`, `Maybe ${key}?`, `Is ${key} the word?`,
];
const ordinary = ['Is Tom one person or many?', 'What is he?', 'Tom 是一个人还是很多人？'];

it('PLAN: a last hint may not offer exactly one printed option as the candidate', { meta: { guards: ['R367.157'] } }, () => {
  const leaked = optionItems.flatMap((item) => candidate(item, item.correctAnswer)
    .filter((line) => !assertsOnePrintedOption(line, item)));
  const safe = optionItems.flatMap((item) => [
    `${item.options![0]} or ${item.options![1]}?`, `${item.options![0]} 还是 ${item.options![1]}？`,
    'Which word fits?', '哪个词合适？',
  ].filter((line) => assertsOnePrintedOption(line, item)));
  expect(leaked).toEqual([]);
  expect(safe).toEqual([]);
  expect(ordinary.filter((line) => assertsOnePrintedOption(line, optionItems[0]!))).toEqual([]);
  expect(assertsOnePrintedOption('“dī”是第一声，“弟”是第几声？', optionItems[5]!)).toBe(false);
});

const recapItem = minus;
const way = ['怎么把 9 凑成 10 的？', '13 先分成 10 和几？', '你先做了什么？'];
const wrongRecap = ['答案是6，你先做了什么？', '为什么最后填6呢？', '你是怎么算出6的？', '答案是8，你先做了什么？', 'Why did you write 6?', '你是怎么用6的？'];
const en: TeachItem = { id: 'e', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'],
  studentAnswer: 'are', correctAnswer: 'is' };
const enPlan = planOf([
  step('Is Tom one person or many?', choice(['one'], ['many']), 'Tom is one person.',
    { questionZh: 'Tom 是一个人还是很多人？', hint: 'One or many?', hintZh: '一个还是很多？',
      hintCheck: choice(['one'], ['many']), togetherZh: 'Tom 是一个人。' }),
  step('Use is or are?', choice(['is'], ['are']), 'We use is.',
    { questionZh: '用 is 还是 are？', hint: 'One uses is or are?', hintZh: '一个人用 is 还是 are？',
      hintCheck: choice(['is'], ['are']), togetherZh: '我们用 is。' }),
], 'Why did you choose are?');
const pens: TeachItem = { id: 'e3', kind: 'english', question: "___ are two pens on the box. (This / These)",
  options: ['This', 'These'], studentAnswer: 'This', correctAnswer: 'These' };
const statesClosing = (plan: TeachPlan, item: TeachItem) =>
  planProblems(plan, item).some((problem) => /closingQuestion: states/.test(problem));

it('PLAN: a recap question may name the way, never a wrong answer', { meta: { guards: ['R367.159'] } }, () => {
  const bad = wrongRecap.filter((q) => !refused({ ...base, closingQuestion: q }, recapItem, /closingQuestion/));
  const good = way.filter((q) => refused({ ...base, closingQuestion: q }, recapItem, /closingQuestion: states/));
  expect(bad).toEqual([]);
  expect(good).toEqual([]);
  expect(planProblems(enPlan, en).some((problem) => /closingQuestion/.test(problem))).toBe(true);
  expect(statesClosing({ ...enPlan, closingQuestion: 'Which word helped you?' }, en)).toBe(false);
  expect(statesClosing({ ...enPlan, closingQuestion: "How did you use 'two' first?" }, pens)).toBe(false);
});
