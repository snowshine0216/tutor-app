import { expect, it } from 'vitest';
import { resolveProfile, type TeachItem, type TeachStep } from '@tutor/shared';
import { plannerPrompt, speakerPrompt } from './prompts';

const item: TeachItem = { id: 'm', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5' };

it('PLAN: teaching uses the resolved age and grade methods without forwarding the learner note', { meta: { guards: ['R367.1'] } }, () => {
  const base = resolveProfile({ age: 9, learnerNote: 'PRIVATE_PROFILE_NOTE' });
  const profile = { ...base, pack: { ...base.pack, label: { zh: '测试年级', en: 'Test grade' }, explainMethods: 'TEST_EXPLAIN', teachingMathMethods: [{ name: 'TEST_METHOD', guidance: 'test' }], mathAnswerRule: 'TEST_NUMBERS' } };
  const plan = plannerPrompt(item, [], profile);
  expect(plan).toContain('9 岁测试年级');
  expect(plan).toContain('TEST_METHOD');
  expect(plan).toContain('TEST_NUMBERS');
  const step: TeachStep = { goal: 'g', question: '几？', hint: '几个？', together: '一。', check: { kind: 'accepted', accepted: ['一'] } };
  const speech = speakerPrompt({ kind: item.kind, question: item.question, currentStep: step, childText: '', reason: 'wrong',
    language: 'zh', returnQuestion: step.hint, isLastStep: false }, profile);
  expect(speech).toContain('9 岁测试年级');
  expect(plan + speech).not.toContain('PRIVATE_PROFILE_NOTE');
  expect(plannerPrompt(item)).toContain('7 岁一年级');
});

it('PLAN: planner receives short grade methods only for maths and gives actionable rules', { meta: { guards: ['R367.61'] } }, () => {
  const math = plannerPrompt(item);
  const en = plannerPrompt({ ...item, kind: 'english' });
  const zh = plannerPrompt({ ...item, kind: 'chinese' });
  for (const name of ['凑十法', '破十法', '缺数']) expect(math).toContain(name);
  expect(math).not.toContain(resolveProfile().pack.explainMethods);
  expect(en + zh).not.toMatch(/凑十法|破十法/);
  expect(math).toContain('最短');
  expect(en).toContain('还是 / or');
  const note = { id: 1, state: 'learned' as const, topic: '左右结构和偏旁', note: '' };
  const chinese = { ...item, kind: 'chinese' as const, correctAnswer: '左右结构', note };
  expect(plannerPrompt(chinese)).toMatch(/标题.*最后一步.*省略/);
  const reviewing = plannerPrompt({ ...chinese, note: { ...note, state: 'review' } });
  expect(reviewing).toContain('绝不要说“我们学过”');
  expect(reviewing).toMatch(/标题.*最后一步.*省略/);
  expect(plannerPrompt({ ...chinese, note: { ...note, topic: '看字形' } })).toContain('第一次用到');
});
