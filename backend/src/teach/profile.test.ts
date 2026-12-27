import { expect, it } from 'vitest';
import { resolveProfile, type TeachItem, type TeachStep } from '@tutor/shared';
import { plannerPrompt, speakerPrompt } from './prompts';

const item: TeachItem = { id: 'm', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5' };

it('PLAN: teaching uses the resolved age and grade methods without forwarding the learner note', { meta: { guards: ['R367.1'] } }, () => {
  const base = resolveProfile({ age: 9, learnerNote: 'PRIVATE_PROFILE_NOTE' });
  const profile = { ...base, pack: { ...base.pack, label: { zh: '测试年级', en: 'Test grade' }, explainMethods: 'TEST_METHOD', mathAnswerRule: 'TEST_NUMBERS' } };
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
