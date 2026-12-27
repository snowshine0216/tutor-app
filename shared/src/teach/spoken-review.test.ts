import { expect, it } from 'vitest';
import { checkSpokenLine, hasFalseEquation, leaksFinalAnswer, planProblems, type TeachItem, type TeachPlan, type TeachStep } from './index';

const math: TeachItem = { id: 'm', kind: 'math_zh', question: '16 - 8 = □', studentAnswer: '9', correctAnswer: '8', check: { kind: 'arith', expr: '16-8' } };
const mathFive: TeachItem = { ...math, question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5', check: { kind: 'arith', expr: '13-8' } };
const cmp: TeachItem = { ...math, question: '13 ○ 8', studentAnswer: '<', correctAnswer: '>', check: { kind: 'compare', left: '13', right: '8' } };
const english: TeachItem = { id: 'e', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };
const chinese: TeachItem = { id: 'c', kind: 'chinese', question: '“林”是什么结构？', options: ['左右结构', '上下结构'], studentAnswer: '上下结构', correctAnswer: '左右结构' };
const pinyin: TeachItem = { ...chinese, question: '弟弟（dī / dì），选正确的拼音。', options: ['dī', 'dì'], studentAnswer: 'dī', correctAnswer: 'dì' };
const sentence: TeachItem = { ...chinese, question: '妈妈、爱、我，连词成句。', options: undefined, studentAnswer: '妈妈爱我', correctAnswer: '我爱妈妈。' };
const ctx = (item: TeachItem) => ({ item, answerRevealed: false, understandingDone: true, noteState: 'none' as const });

const first: TeachStep = { goal: '看个位', question: '3 够减 8 吗？', check: { kind: 'accepted', accepted: ['不够'], wrong: ['够'] },
  hint: '3 比 8 大还是小？', hintCheck: { kind: 'accepted', accepted: ['小'], wrong: ['大'] }, together: '不够减。' };
const last: TeachStep = { goal: '合起来', question: '13 减 8 等于几？', hint: '把 2 和 3 加起来是多少？', together: '2 + 3 = 5。',
  check: { kind: 'calc', expr: '13-8', expected: 5 }, hintCheck: { kind: 'calc', expr: '2+3', expected: 5 } };
const plan: TeachPlan = { noteFits: false, noteId: null, steps: [first, last], closingQuestion: '先做什么？' };

it('PLAN: B6 catches answer announcements for every subject even when the key is printed', { meta: { guards: ['R367.11'] } }, () => {
  const cases = [
    [chinese, '答案是左右结构，对吗？'], [pinyin, '答案是 dì，对吗？'], [pinyin, '应该选 dì。你看到了吗？'],
    [sentence, '答案是我爱妈妈，对吗？'], [english, 'The answer is is, okay?'], [{ ...english, correctAnswer: 'are' }, 'The answer is are, okay?'],
    [english, '写 “is”，好吗？'], [english, 'Choose “is” here. Can you see it?'], [english, 'Tom is happy. Can you read it?'],
    [math, '答案就是 8，对吗？'], [math, '还剩八个，对吗？'], [math, '正确答案：8，对吗？'],
    [cmp, '填大于号，对吗？'], [cmp, '13 大于 8，对吗？'], [cmp, '13 > 8，对吗？'],
    [mathFive, 'The answer is five.'], [mathFive, 'It is five, right?'], [mathFive, '2 和 3 合起来就是答案，对吗？'],
  ] as const;
  expect(cases.filter(([item, line]) => !leaksFinalAnswer(line, item)).map(([, line]) => line)).toEqual([]);
});

it('PLAN: B6 allows ordinary grammar operands and neutral choices without announcing an answer', { meta: { guards: ['R367.12'] } }, () => {
  expect(leaksFinalAnswer('Is Tom one person?', { ...english, question: 'Tom ___ happy.', options: undefined })).toBe(false);
  expect(leaksFinalAnswer('Tom is one person. Is he one or many?', english)).toBe(false);
  expect(leaksFinalAnswer('Do we use “is” or “are”?', english)).toBe(false);
  expect(leaksFinalAnswer('是左右结构还是上下结构？', chinese)).toBe(false);
  expect(leaksFinalAnswer('Do we need a less than sign or a greater than sign?', cmp)).toBe(false);
  expect(leaksFinalAnswer('6 够减 8 吗？', math)).toBe(false);
});

it('PLAN: B7 checks complete spoken arithmetic splits comparisons and regrouping', { meta: { guards: ['R367.13'] } }, () => {
  const falseLines = ['10 减 8 还剩 3', '10 减 8 剩 3', '10 减 8 就是 3', '2 加 2 一共是 6', '13 分成 10 和 4',
    '2 和 2 合起来是 6', '3 比 8 大', '3 比 8 多', '3 够减 8', '8 不够减 3', '3 > 8', '3 大于 8',
    '10 minus 8 is 3', 'Ten minus eight is three', 'four plus two is seven', '(10 - 8) + 3 = 6',
    '十减去八，等于三', '10 - 8 ≠ 2', '8 再添 3 是 10', '10 个减 8 个等于 3 个'];
  const trueLines = ['(10 - 4) ÷ 2 = 3', '13 拆成 10 和 3', '3 不够减 8', '3 比 8 小', '3 比 8 少 5',
    '3 够减 8 吗？', '3 比 8 大还是小？', '10 minus 8 is 2', '2 和 2 合起来一共是 4'];
  expect(falseLines.filter((line) => !hasFalseEquation(line))).toEqual([]);
  expect(trueLines.filter(hasFalseEquation)).toEqual([]);
});

it('PLAN: B8 every final accepted answer matches the key without overlap or a sheet answer', { meta: { guards: ['R367.14'] } }, () => {
  const bad = [
    { item: mathFive, accepted: ['5', '6'], wrong: [] },
    { item: mathFive, accepted: ['5'], wrong: ['五个'] },
    { item: english, accepted: ['is', 'are'], wrong: [] },
    { item: { ...english, acceptedAnswers: ['are'] }, accepted: ['are'], wrong: [] },
  ];
  expect(bad.map(({ item, accepted, wrong }) =>
    planProblems({ ...plan, steps: [first, { ...last, check: { kind: 'accepted', accepted, wrong } }] }, item)
      .some((p) => /last step.*(?:answer|overlap)/.test(p)))).toEqual([true, true, true, true]);
});

it('PLAN: B7 and B8 calculate the right and wrong choices for an enough or size question', { meta: { guards: ['R367.15'] } }, () => {
  const wrongEnough = { ...first, check: { kind: 'accepted' as const, accepted: ['够'], wrong: ['不够'] } };
  const wrongSize = { ...first, hintCheck: { kind: 'accepted' as const, accepted: ['大'], wrong: ['小'] } };
  const problems = (step: TeachStep) => planProblems({ ...plan, steps: [step, last] }, mathFive);
  expect(problems(first)).toEqual([]);
  expect(problems(wrongEnough).join(' ')).toMatch(/step 1 check.*calculator/);
  expect(problems(wrongSize).join(' ')).toMatch(/step 1 hint check.*calculator/);
});

it('PLAN: B6 and B7 check the goal and the explanation of the wrong answer before forwarding them', { meta: { guards: ['R367.16'] } }, () => {
  const bad = { ...plan,  steps: [{ ...first, goal: '答案是五；3 比 8 大' }, last] };
  const problems = planProblems(bad, mathFive).join(' ');
  expect(problems).toMatch(/goal.*leak/);
  expect(problems).toMatch(/goal.*false calculation/);
  expect(problems).not.toMatch(/whyWrong/);
  expect(planProblems(plan, mathFive)).toEqual([]);
});

it('PLAN: B9 any claim of past learning needs a learned note', { meta: { guards: ['R367.17'] } }, () => {
  const variants = ['我们学过', '我们之前学过', '我们已经学过', '我们用学过的', '你学过', '咱们学过',
    '老师教过你', '上次我们学了', 'We learned this before', 'I taught you this', 'you learnt it'];
  const bad = variants.filter((lead) => !checkSpokenLine(`${lead}，还记得吗？`, ctx(mathFive)).some((p) => p.includes('learned')));
  expect(bad).toEqual([]);
  expect(checkSpokenLine('我们之前学过破十法，记得吗？', { ...ctx(mathFive), noteState: 'learned', learnedTopic: '破十法' })).toEqual([]);
});

it('PLAN: the last question currently can state the answer and the stricter setting blocks it', { meta: { guards: ['R367.18'] } }, () => {
  const line = '2 + 3 = 5，合起来是 5 个，对吗？';
  expect(checkSpokenLine(line, ctx(mathFive))).toContain('gives away the final answer before the last step');
  const steps = [first, { ...last, question: line, hint: line }];
  const problems = planProblems({ ...plan, steps }, mathFive).join(' ');
  expect(problems).toMatch(/step 2 question.*leaks.*step 2 hint.*leaks/);
  expect(planProblems(plan, mathFive)).toEqual([]);
});

it('PLAN: an explicit arithmetic or split question must agree with its own check', { meta: { guards: ['R367.38'] } }, () => {
  const split = { ...first, question: '13 可以分成 10 和几？', check: { kind: 'calc' as const, expr: '1+1', expected: 2 } };
  const subtraction = { ...first, hint: '10 减 8 还剩几个？', hintCheck: { kind: 'calc' as const, expr: '9-8', expected: 1 } };
  expect(planProblems({ ...plan, steps: [split, last] }, mathFive).join(' ')).toMatch(/step 1 check.*question/);
  expect(planProblems({ ...plan, steps: [subtraction, last] }, mathFive).join(' ')).toMatch(/step 1 hint check.*question/);
});

it('PLAN: natural equations with measure words and Chinese numerals retain their complete left side', { meta: { guards: ['R367.40'] } }, () => {
  expect(['10 减 8 等于 2 个，对吗？', '一加一等于二，对吗？', '2 加 3 等于 5。合起来是几个？'].filter(hasFalseEquation)).toEqual([]);
});

it('PLAN: spoken number descriptions and formal numerals can give the answer away', { meta: { guards: ['R367.41'] } }, () => {
  const lines = ['比 6 少 1 就是答案，对吗？', '4 的后面一个数就是答案，对吗？', '伍，对吗？',
    'V 对吗？', '一只手的手指那么多，对吗？'];
  expect(lines.filter((line) => !leaksFinalAnswer(line, mathFive))).toEqual([]);
  expect(leaksFinalAnswer('大于号的嘴朝哪边？', cmp)).toBe(true);
});

it('PLAN: a calculator disagreement with the stored worksheet key blocks the talk', { meta: { guards: ['R367.44'] } }, () => {
  const stale = { ...mathFive, studentAnswer: '4', correctAnswer: '6' };
  expect(planProblems(plan, stale).join(' ')).toMatch(/worksheet key.*calculator/);
});
