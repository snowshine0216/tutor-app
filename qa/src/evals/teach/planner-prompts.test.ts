import { expect, it } from 'vitest';
import { checkClues, planProblems, repairPlan, type TeachItem, type TeachPlan } from '@tutor/shared';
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
  expect(planProblems(enEx!.plan, exampleItems.en)).toEqual(['step 2 togetherZh: must state just the checked worksheet answer']);
  expect(planProblems(zhEx!.plan, exampleItems.zh)).toEqual([]);
  expect(planProblems(repairPlan(mathEx!.plan, exampleItems.math), exampleItems.math)).toEqual([]);
  expect(planProblems(repairPlan(enEx!.plan, exampleItems.en), exampleItems.en)).toEqual([]);
  expect(planProblems(repairPlan(zhEx!.plan, exampleItems.zh), exampleItems.zh)).toEqual([]);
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

it('PLAN: both demonstrations give the key and neither offers the other worksheet option as an answer', { meta: { guards: ['R367.152'] } }, () => {
  const item: TeachItem = { id: 'x', kind: 'english', question: 'Tom ___ happy. (is / are)', correctAnswer: 'is',
    studentAnswer: 'are', options: ['is', 'are'] };
  const { plan } = extractExample(plannerPrompt(item));
  const ending = { ...plan.steps.at(-1)!, together: 'We can say is or are.', togetherZh: 'Tom are happy。',
    check: { kind: 'accepted' as const, accepted: ['is'] } };
  const fixed = repairPlan({ ...plan, steps: [...plan.steps.slice(0, -1), ending] }, item).steps.at(-1)!;
  expect(fixed).toMatchObject({ together: 'We can say “is”.', togetherZh: '可以说“is”。' });
});

it('PLAN: the last questions and hints refuse a single option statement or confirmation in either language', { meta: { guards: ['R367.153'] } }, () => {
  const item: TeachItem = { id: 'x', kind: 'english', question: 'Tom ___ happy. (is / are)', correctAnswer: 'is',
    studentAnswer: 'are', options: ['is', 'are'] };
  const { plan } = extractExample(plannerPrompt(item));
  const step = { ...plan.steps.at(-1)!, question: 'For Tom, is or are?', hint: 'Which fits, is or are?',
    questionZh: 'Tom 后面用 is 还是 are？', hintZh: '填 is 还是 are？',
    together: 'Tom is happy.', togetherZh: 'Tom 后面用 is。',
    check: { kind: 'accepted' as const, accepted: ['is'] }, hintCheck: { kind: 'accepted' as const, accepted: ['is'] } };
  const validate = (change = {}) => planProblems({ ...plan, steps: [...plan.steps.slice(0, -1), { ...step, ...change }] }, item);
  expect(validate()).toEqual([]);
  for (const change of [{ hint: 'We say is for Tom, right?' }, { question: 'Tom needs is here, right?' },
    { questionZh: 'Tom 后面写 is 就行，对吗？' }, { hintZh: '这里应该写 are 才合适，是吧？' },
    { hint: 'Tom needs are here. Which word fits?' }]) {
    expect(validate(change), JSON.stringify(change)).toContainEqual(expect.stringMatching(/option|leaks/));
  }
});

it('PLAN: a longer printed option does not also state the option it contains', { meta: { guards: ['R367.154'] } }, async () => {
  const { statesOnlyWorksheetKey, assertsOnePrintedOption } = await import('../../../../shared/src/teach/final-answer');
  const item: TeachItem = { id: 'x', kind: 'chinese', question: '填合适的词（会 / 不会）。', correctAnswer: '不会',
    studentAnswer: '会', options: ['会', '不会'] };
  expect(statesOnlyWorksheetKey('答案是“不会”。', item)).toBe(true);
  expect(statesOnlyWorksheetKey('答案是不会或能。', item)).toBe(false);
  expect(statesOnlyWorksheetKey('答案是不会或会。', item)).toBe(false);
  expect(assertsOnePrintedOption('这里用不会，对吗？', item)).toBe(true);
  expect(assertsOnePrintedOption('这里用会还是不会？', item)).toBe(false);
});
