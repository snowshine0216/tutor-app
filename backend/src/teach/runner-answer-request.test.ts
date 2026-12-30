import { afterEach, expect, it, vi } from 'vitest';
import type { EngineEvent, TeachItem, TeachPlan } from '@tutor/shared';
import { fakeProvider } from '../brain/fake';
import { createTalkSession } from './index';

const item: TeachItem = { id: 'm', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5', check: { kind: 'arith', expr: '13-8' } };
const plan: TeachPlan = {
  noteFits: false, noteId: null, closingQuestion: '你先做了什么？',
  steps: [
    { goal: '看个位', question: '3 够减 8 吗？', hint: '3 比 8 大还是小？', together: '不够。',
      check: { kind: 'accepted', accepted: ['不够'], wrong: ['够'] }, hintCheck: { kind: 'accepted', accepted: ['小'], wrong: ['大'] } },
    { goal: '合起来', question: '13 减 8 等于几？', hint: '拿走 8 个，还剩几个？', together: '13 - 8 = 5。',
      check: { kind: 'calc', expr: '13-8', expected: 5 }, hintCheck: { kind: 'calc', expr: '13-8', expected: 5 } },
  ],
};
const child = (text: string): EngineEvent => ({ type: 'child', text });

const hang = async () => {
  const provider = fakeProvider([]);
  const complete = vi.fn(() => new Promise<never>(() => {}));
  const session = createTalkSession(item, plan, {
    brain: { provider: { ...provider, complete }, effort: 'low', record: () => {}, now: () => new Date() },
    lookup: { entries: () => [], search: async () => null },
  });
  const pending = session.send(child('为什么？'));
  await vi.advanceTimersByTimeAsync(0);
  expect(complete).toHaveBeenCalledOnce();
  return { session, pending };
};

afterEach(() => vi.useRealTimers());

it('STEP: a spoken answer request during a pending line counts once and gives a hint', { meta: { guards: ['R367.133'] } }, async () => {
  vi.useFakeTimers();
  const { session, pending } = await hang();
  const first = session.send(child('看答案'));
  const second = session.send(child('看答案'));
  await vi.advanceTimersByTimeAsync(10_000);
  await pending;
  const hinted = await first;
  const revealed = await second;
  expect(hinted.spoken.join('')).toContain('3 比 8 大还是小？');
  expect(hinted.spoken.join('')).not.toContain('答案是');
  expect(revealed.state.status).toBe('ended_revealed');
  expect(revealed.spoken.join('')).toContain('答案是');
});
