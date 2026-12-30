import { afterEach, expect, it, vi } from 'vitest';
import type { TeachItem, TeachPlan } from '@tutor/shared';
import { fakeProvider } from '../brain/fake';
import { createTalkSession } from './runner';

const item: TeachItem = { id: 'm', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5' };
const check = { kind: 'calc' as const, expr: '13-8', expected: 5 };
const step = { goal: '减法', question: '13 减 8 是几？', hint: '拿走 8 个还剩几个？', together: '13 - 8 = 5。', check, hintCheck: check };
const plan: TeachPlan = { noteFits: false, noteId: null, steps: [step, step], closingQuestion: '先做什么？' };
const prompt = { type: 'child', text: '我画完以后在草稿纸上写了5' } as const;
const sessionWith = (provider: ReturnType<typeof fakeProvider>) =>
  createTalkSession(item, plan, { brain: { provider, effort: 'low', now: () => new Date(), record: () => {} }, lookup: { entries: () => [] } });

afterEach(() => vi.useRealTimers());

it('STEP: unreadable and timed-out extracts leave the step and misses unchanged', { meta: { guards: ['R367.84'] } }, async () => {
  vi.useFakeTimers();
  const complete = vi.fn(() => new Promise<never>(() => {}));
  const pending = sessionWith({ ...fakeProvider([]), complete }).send(prompt);
  const done = vi.fn();
  void pending.then(done);
  await vi.advanceTimersByTimeAsync(2_999);
  expect(complete).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  const unreadable = sessionWith(fakeProvider(['{"said":"5","right":true}'])).send(prompt);
  for (const reply of [await pending, await unreadable]) {
    expect(reply.state).toMatchObject({ stepIndex: 0, misses: 0 });
    expect(reply.lines[0]?.reason).toBe('clarify');
  }
});

it('STEP: the reader skips controls and cannot rescue a negation or a second option', { meta: { guards: ['R367.86'] } }, async () => {
  const english: TeachItem = { id: 'e', kind: 'english', question: 'Tom ___ happy.', correctAnswer: 'is', studentAnswer: 'are', options: ['is', 'are'] };
  const choice = { ...step, question: 'Which word: is or are?', hint: 'Which word fits?',
    check: { kind: 'accepted' as const, accepted: ['is'], wrong: ['are'] } };
  const provider = fakeProvider(['{"said":"is"}', '{"said":"is"}']);
  const session = createTalkSession(english, { ...plan, steps: [choice, choice] },
    { brain: { provider, effort: 'low', now: () => new Date(), record: () => {} }, lookup: { entries: () => [] } });
  for (const text of ['okay', 'wait', 'I am hungry']) await session.send({ type: 'child', text });
  expect(provider.calls).toHaveLength(0);
  for (const text of ['On my paper it says not is', 'I wrote is and crossed out are']) {
    expect((await session.send({ type: 'child', text })).state).toMatchObject({ stepIndex: 0, misses: 0 });
  }
  expect(provider.calls).toHaveLength(2);
});

it('STEP: a number with a new noun counts, but not beside a denial or a second number', { meta: { guards: ['R367.105'] } }, async () => {
  const splitPlan = { ...plan, steps: [{ ...step, question: '13 可以分成 10 和几？', hint: '还要添几个？', check: { kind: 'calc' as const, expr: '13-10', expected: 3 } }, step] };
  const reached = async (text: string) => {
    const session = createTalkSession(item, splitPlan, { brain: { provider: fakeProvider([JSON.stringify({ said: text })]), effort: 'low', now: () => new Date(), record: () => {} }, lookup: { entries: () => [] } });
    return (await session.send({ type: 'child', text })).state.stepIndex;
  };
  expect(await Promise.all(['三颗星星', '还有三朵小花'].map(reached))).toEqual([1, 1]);
  expect(await Promise.all(['四颗星星', '不是三颗星星', '三颗星星和四朵花'].map(reached))).toEqual([0, 0, 0]);
});
