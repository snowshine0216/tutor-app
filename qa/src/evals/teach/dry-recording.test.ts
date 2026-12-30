import { expect, it } from 'vitest';
import { recordedPlan } from './dry';
import type { TeachRecordedTalk } from './runner';

it('EVAL: a dry run plays a newer recorded plan exactly as the model wrote it', { meta: { guards: ['R367.99'] } }, () => {
  const check = { kind: 'accepted', accepted: ['2'] };
  const step = { goal: '拆开', question: '12 可以分成 10 和几？', check, hint: '个位是几？', hintCheck: check, clue: '看看 12。', together: '分成 10 和 2。' };
  const plan = { noteFits: false, noteId: null, steps: [step], closingQuestion: '你先看了哪里？' };
  const talk = (steps: object[]) => ({ id: 'm4:silent', caseId: 'm4', planCalls: [{ text: JSON.stringify({ ...plan, steps }) }] }) as unknown as TeachRecordedTalk;
  expect(recordedPlan(talk([step]), 'math_zh')).toEqual(plan);
  expect(() => recordedPlan(talk([{ ...step, hintCheck: undefined }]), 'math_zh')).toThrow(/dry mode needs recording 1/);
});
