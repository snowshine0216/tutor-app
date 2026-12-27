import { expect, it } from 'vitest';
import { planProblems, type TeachItem, type TeachPlan } from '@tutor/shared';
import { plannerPrompt } from '../../../../backend/src/teach/prompts';
import { spokenNumbers } from '../../../../shared/src/teach/spoken-numbers';
import { loadTeachCases } from './cases';

const cases = loadTeachCases(new URL('../../../evals/teach/cases.json', import.meta.url).pathname);

const extractExample = (prompt: string) => {
  const match = prompt.match(/示例（[^）]+）：\n(\{[^\n]+\})/);
  expect(match, 'worked example JSON').not.toBeNull();
  return { raw: match![0]!, plan: JSON.parse(match![1]!) as TeachPlan };
};

const evalNumbers = new Set(cases.items.flatMap((it) =>
  [it.question, it.studentAnswer, it.correctAnswer].flatMap((s) => spokenNumbers(s))));
const evalEnAnswers = new Set(cases.items.filter((it) => it.kind === 'english').flatMap((it) =>
  [it.studentAnswer, it.correctAnswer, ...(it.options ?? []), ...(it.acceptedAnswers ?? [])].map((s) => s.toLowerCase())));
const evalZhAnswers = new Set(cases.items.filter((it) => it.kind === 'chinese').flatMap((it) =>
  [it.studentAnswer, it.correctAnswer, ...(it.options ?? []), ...(it.acceptedAnswers ?? [])]));

it('EVAL: each subject prompt has a valid worked example disjoint from eval cases', { meta: { guards: ['R368.13'] } }, () => {
  const mathItem: TeachItem = { id: 'ex-m', kind: 'math_zh', question: '11 ○ 17', studentAnswer: '>', correctAnswer: '<', check: { kind: 'compare', left: '11', right: '17' } };
  const enItem: TeachItem = { id: 'ex-e', kind: 'english', question: 'Snow feels ___. (hot / cold)', options: ['hot', 'cold'], studentAnswer: 'hot', correctAnswer: 'cold' };
  const zhItem: TeachItem = { id: 'ex-c', kind: 'chinese', question: '写出“热”的反义词。', studentAnswer: '暖', correctAnswer: '冷' };

  const mathEx = extractExample(plannerPrompt(mathItem));
  const enEx = extractExample(plannerPrompt(enItem));
  const zhEx = extractExample(plannerPrompt(zhItem));

  expect(planProblems(mathEx.plan, mathItem)).toEqual([]);
  expect(planProblems(enEx.plan, enItem)).toEqual([]);
  expect(planProblems(zhEx.plan, zhItem)).toEqual([]);
  expect(enEx.plan.steps.every((s) => Boolean(s.questionZh && s.hintZh && s.togetherZh))).toBe(true);

  for (const ex of [mathEx, enEx, zhEx]) {
    expect(spokenNumbers(ex.raw).filter((n) => evalNumbers.has(n))).toEqual([]);
  }
  const enWords = enEx.raw.toLowerCase().match(/[a-z]+/g) ?? [];
  expect(enWords.filter((w) => evalEnAnswers.has(w))).toEqual([]);
  expect([...evalZhAnswers].filter((ans) => zhEx.raw.includes(ans))).toEqual([]);
});

it('PLAN: planner prompts use 先拆较小的数, exact note placement, leaking-title rule, and subject-scoped rules', { meta: { guards: ['R368.14'] } }, () => {
  const mathItem: TeachItem = { id: 'm', kind: 'math_zh', question: '8 + 5 = □', studentAnswer: '12', correctAnswer: '13', check: { kind: 'arith', expr: '8+5' },
    note: { id: 2, topic: '凑十法', state: 'learned', note: '' } };
  const mathPrompt = plannerPrompt(mathItem);
  expect(mathPrompt).toContain('先拆较小的数');
  expect(mathPrompt).not.toContain('先拆小数');
  expect(mathPrompt).toContain('放进那一步的 question');

  const enLearned: TeachItem = { id: 'e', kind: 'english', question: 'She ___ a red cup. (has / have)', options: ['has', 'have'],
    studentAnswer: 'have', correctAnswer: 'has', note: { id: 7, topic: 'subject-verb agreement', state: 'learned', note: '' } };
  const enPrompt = plannerPrompt(enLearned);
  expect(enPrompt).toContain('放进那一步的 questionZh');
  expect(enPrompt).toContain('每一步');
  expect(enPrompt).not.toMatch(/凑十法|破十法|先拆较小的数|三数关系/);

  const leaking: TeachItem = { id: 'c', kind: 'chinese', question: '“林”是什么结构？', options: ['左右结构', '上下结构'],
    studentAnswer: '上下结构', correctAnswer: '左右结构', note: { id: 9, topic: '左右结构和偏旁', state: 'learned', note: '' } };
  const zhPrompt = plannerPrompt(leaking);
  expect(zhPrompt).toContain('不说标题就绝不要说“我们学过”');
  expect(zhPrompt).not.toMatch(/凑十法|破十法|calc|双语|三数关系/);
});
