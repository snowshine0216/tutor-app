import { expect, it } from 'vitest';
import { checkClues, planProblems, type TeachItem, type TeachPlan } from '@tutor/shared';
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

const exampleItems: Record<'math' | 'en' | 'zh', TeachItem> = {
  math: { id: 'ex-m', kind: 'math_zh', question: '11 ○ 17', studentAnswer: '>', correctAnswer: '<', check: { kind: 'compare', left: '11', right: '17' } },
  en: { id: 'ex-e', kind: 'english', question: 'Snow feels ___. (hot / cold)', options: ['hot', 'cold'], studentAnswer: 'hot', correctAnswer: 'cold' },
  zh: { id: 'ex-c', kind: 'chinese', question: '写出“热”的反义词。', studentAnswer: '暖', correctAnswer: '冷' },
};

const checkExamples = () => {
  const [mathEx, enEx, zhEx] = [exampleItems.math, exampleItems.en, exampleItems.zh].map((it) => extractExample(plannerPrompt(it)));
  expect(planProblems(mathEx!.plan, exampleItems.math)).toEqual([]);
  expect(planProblems(enEx!.plan, exampleItems.en)).toEqual([]);
  expect(planProblems(zhEx!.plan, exampleItems.zh)).toEqual([]);
  const examples = [mathEx!, enEx!, zhEx!];
  expect(examples.map(({ plan }, i) => checkClues(plan, Object.values(exampleItems)[i]!).problems)).toEqual([[], [], []]);
  expect(enEx!.plan.steps.every((s) => Boolean(s.questionZh && s.hintZh && s.togetherZh))).toBe(true);
  for (const ex of [mathEx!, enEx!, zhEx!]) expect(spokenNumbers(ex.raw).filter((n) => evalNumbers.has(n))).toEqual([]);
  expect((enEx!.raw.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => evalEnAnswers.has(w))).toEqual([]);
  expect([...evalZhAnswers].filter((ans) => zhEx!.raw.includes(ans))).toEqual([]);
};

const checkPromptRules = () => {
  const mathItem: TeachItem = { id: 'm', kind: 'math_zh', question: '8 + 5 = □', studentAnswer: '12', correctAnswer: '13', check: { kind: 'arith', expr: '8+5' },
    note: { id: 2, topic: '凑十法', state: 'learned', note: '' } };
  const enLearned: TeachItem = { id: 'e', kind: 'english', question: 'She ___ a red cup. (has / have)', options: ['has', 'have'],
    studentAnswer: 'have', correctAnswer: 'has', note: { id: 7, topic: 'subject-verb agreement', state: 'learned', note: '' } };
  const leaking: TeachItem = { id: 'c', kind: 'chinese', question: '“林”是什么结构？', options: ['左右结构', '上下结构'],
    studentAnswer: '上下结构', correctAnswer: '左右结构', note: { id: 9, topic: '左右结构和偏旁', state: 'learned', note: '' } };
  expect(plannerPrompt(mathItem)).toContain('先拆较小的数');
  expect(plannerPrompt(mathItem)).not.toContain('先拆小数');
  expect(plannerPrompt(mathItem)).toContain('放进那一步的 question');
  expect(plannerPrompt(enLearned)).toContain('放进那一步的 questionZh');
  expect(plannerPrompt(enLearned)).toContain('每一步');
  expect(plannerPrompt(enLearned)).not.toMatch(/凑十法|破十法|先拆较小的数|三数关系/);
  expect(plannerPrompt(leaking)).toContain('省略标题，也不要说“我们学过”');
  expect(plannerPrompt(leaking)).not.toMatch(/凑十法|破十法|calc|双语|三数关系/);
};

it('EVAL: each subject prompt has a valid worked example disjoint from eval cases', { meta: { guards: ['R369.13'] } }, checkExamples);

it('PLAN: planner prompts use 先拆较小的数, exact note placement, leaking-title rule, and subject-scoped rules', { meta: { guards: ['R369.14'] } }, checkPromptRules);
