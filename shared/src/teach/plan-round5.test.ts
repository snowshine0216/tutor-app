import { expect, it } from 'vitest';
import { planProblems, type TeachItem, type TeachPlan, type TeachStep } from './index';

const choice = (accepted: string[], wrong?: string[]) => ({ kind: 'accepted' as const, accepted, wrong });
const step = (question: string, check: TeachStep['check'], together: string): TeachStep =>
  ({ goal: '看线索', question, hint: question, check, hintCheck: check, together });
const calc = (expr: string, expected: number) => ({ kind: 'calc' as const, expr, expected });
const plan = (steps: TeachStep[], closingQuestion = '你先看了哪里？'): TeachPlan =>
  ({ steps, noteFits: false, noteId: null, closingQuestion });

it('PLAN: maths in English can restate the story after the understanding step', { meta: { guards: ['R367.57'] } }, () => {
  const item: TeachItem = { id: 'me2', kind: 'math_en', question: 'Mia has 7 pears. Leo gives her 6 more. How many pears now?',
    studentAnswer: '12', correctAnswer: '13', check: { kind: 'arith', expr: '7+6' } };
  const first = step('gives 是“给”，梨变多还是变少？', choice(['变多'], ['变少']), 'Leo 给 Mia 6 个梨，所以梨变多了。');
  const next = step('原来有 7 个，一共还要加多少？', choice(['6']), '再加 6 个。');
  const last = step('7 加 6 是几？', calc('7+6', 13), '7 + 6 = 13。');
  expect(planProblems(plan([first, next, last]), item)).toEqual([]);
});

it('PLAN: an unsafe worksheet explanation alone does not reject the plan', { meta: { guards: ['R367.58'] } }, () => {
  const item: TeachItem = { id: 'm', kind: 'math_zh', question: '13 − 8 = □', studentAnswer: '6',
    correctAnswer: '5', check: { kind: 'arith', expr: '13-8' } };
  const first = step('3 比 8 大还是小？', choice(['小'], ['大']), '3 比 8 小。');
  const last = step('13 减 8 等于几？', calc('13-8', 5), '13 − 8 = 5。');
  const legacy = { ...plan([first, last]), whyWrong: '答案是五。' };
  expect(planProblems(legacy, item)).toEqual([]);
});

it('PLAN: a worksheet key works in both languages without printed options', { meta: { guards: ['R367.59'] } }, () => {
  const item: TeachItem = { id: 'am', kind: 'english', question: 'I ___ a boy.', studentAnswer: 'are', correctAnswer: 'am' };
  const first = { ...step('Who is speaking?', choice(['I', '我']), 'The speaker is talking.'), questionZh: '是谁在说话？',
    hintZh: '说的是谁？', togetherZh: '说的是自己。' };
  const last = { ...step('What goes in the blank?', choice(['am']), 'I am a boy.'), questionZh: '空格里填什么？',
    hintZh: '这里填哪个词？', togetherZh: '填 am。' };
  expect(planProblems(plan([first, last], 'What did you look at first?'), item)).toEqual([]);
});

it('PLAN: a leaking note title has an actionable rewrite and may be named in the last step', { meta: { guards: ['R367.60'] } }, () => {
  const item: TeachItem = { id: 'c1', kind: 'chinese', question: '“林”是什么结构？', studentAnswer: '上下结构',
    options: ['左右结构', '上下结构'], correctAnswer: '左右结构',
    note: { id: 9, topic: '左右结构和偏旁', state: 'learned', note: '' } };
  const first = step('“林”的左边是什么字？', choice(['木']), '左边是木。');
  const last = step('想想我们学过的“左右结构和偏旁”，是什么结构？', choice(['左右结构']), '是左右结构。');
  const fit = { ...plan([first, last]), noteFits: true, noteId: 9 };
  expect(planProblems(fit, item).join(' ')).toMatch(/step 2 question.*leaks/);
  const neutral = step('林是什么结构？', choice(['左右结构']), '是左右结构。');
  expect(planProblems({ ...fit, steps: [first, neutral] }, item)).toEqual([]);
  const early = { ...first, question: '我们学过“左右结构和偏旁”，左边是什么字？' };
  expect(planProblems({ ...fit, steps: [early, last] }, item).join(' ')).toMatch(/note title.*omit/i);
});

it('PLAN: a long first demonstration must fit the closing recap too', { meta: { guards: ['R367.75'] } }, () => {
  const item: TeachItem = { id: 'am', kind: 'english', question: 'I ___ a boy.', studentAnswer: 'are', correctAnswer: 'am' };
  const first = { ...step('Who is speaking?', choice(['I', '我']),
    'The person speaking in the sentence is talking about themself.'), questionZh: '是谁在说话？',
    hintZh: '说的是谁？', togetherZh: '说的是自己。' };
  const last = { ...step('What fits?', choice(['am']), 'I am a boy.'), questionZh: '空格里填什么？',
    hintZh: '这里填哪个词？', togetherZh: '填 am。' };
  const long = { ...first, together: 'The person speaking in the sentence is talking about their own self.' };
  expect(planProblems(plan([first, last], 'What did you look at first?'), item)).toEqual([]);
  expect(planProblems(plan([long, last], 'What did you look at first?'), item)).toEqual([expect.stringMatching(/end_dont_know\/en.*too long/)]);
});
