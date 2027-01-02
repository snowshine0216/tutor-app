import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { createTalkSession } from './index';
import type { TeachItem, TeachPlan } from '@tutor/shared';

const item: TeachItem = {
  id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5', check: { kind: 'arith', expr: '13-8' },
};
const plan: TeachPlan = {
  noteFits: false,
  noteId: null,
  steps: [
    { goal: '看个位', question: '3 够减 8 吗？', check: { kind: 'accepted', accepted: ['不够'], wrong: ['够'] }, hint: '3 比 8 大还是小？', together: '不够。' },
    { goal: '算出来', question: '13 减 8 等于几？', check: { kind: 'calc', expr: '13-8', expected: 5 }, hint: '先算 10 减 8 是几，再加 3 呢？', together: '等于 5。' },
  ],
  closingQuestion: '你先算的什么？',
};

const clock = { id: 9, subject: 'math' as const, topic: '认识钟表', state: 'learned' as const, note: '分针指12', pitfalls: '', grade: '一年级' as const, semester: '上半学期' as const, term: '一年级 上半学期' as const, learnedOn: '2026-12-01', updated: 1 };

const jsonLine = (say: string) => JSON.stringify({ say });

const checkLookupDoesNotPersist = async () => {
  const provider2 = fakeProvider([jsonLine('3 比 8 小呀。')]);
  const session2 = createTalkSession(item, plan, {
    brain: { provider: provider2, effort: 'low', record: () => {}, now: () => new Date() },
    lookup: { entries: () => [], search: async (_s, q) => (q.includes('看个位') ? clock : null) },
  });
  await session2.send({ type: 'child', text: '够' });
  await session2.send({ type: 'child', text: '够' });
  await session2.send({ type: 'child', text: '为什么？' });
  expect(provider2.calls[provider2.calls.length - 1].prompt).not.toContain('认识钟表');
};

describe('createTalkSession', () => {
  it('STEP: serializes concurrent events so two events at once never skip a step', { meta: { guards: ['R365.28'] } }, async () => {
    const provider = fakeProvider([jsonLine('3 个不够减 8 个。3 够减 8 吗？')]);
    const session = createTalkSession(item, plan, {
      brain: { provider, effort: 'low', record: () => {}, now: () => new Date() },
      lookup: { entries: () => [] },
    });
    const [r1, r2] = await Promise.all([
      session.send({ type: 'child', text: '不够' }),
      session.send({ type: 'child', text: '5' }),
    ]);
    expect([r1.state.stepIndex, r2.state.stepIndex, r2.state.inClosing]).toEqual([1, 1, true]);
    expect([session.state().stepIndex, session.state().turns]).toEqual([1, 2]);
  });

  it('FIND: second miss calls speaker with the looked-up note for that turn only and records line fallbacks', { meta: { guards: ['R365.51'] } }, async () => {
    const provider = fakeProvider([jsonLine('用手指比一比。'), jsonLine('答案是 5。')]);
    const session = createTalkSession(item, plan, {
      brain: { provider, effort: 'low', record: () => {}, now: () => new Date() },
      lookup: { entries: () => [clock], search: async () => clock },
    });
    await session.send({ type: 'child', text: '够' });
    const miss2 = await session.send({ type: 'child', text: '够' });
    expect(miss2.lines[0]).toMatchObject({ reason: 'miss_twice', source: 'model', usedFallback: false });
    expect(provider.calls[0].prompt).toContain('可能不适用于这道题');
    expect(session.state().activeNote).toBeNull();
    await checkLookupDoesNotPersist();
  });
});

const traffic: TeachItem = { id: 'lights', kind: 'english', question: 'Red light: go or stop?', correctAnswer: 'stop',
  studentAnswer: 'go', options: ['go', 'stop'] };
const first = { goal: 'colour', question: 'What colour?', hint: 'Look at the light?', together: 'Red.',
  check: { kind: 'accepted' as const, accepted: ['red'] } };
const last = { ...first, question: 'Go or stop?', check: { ...first.check, accepted: ['stop'], wrong: ['go'] } };
const trafficSession = (item: TeachItem = traffic) => createTalkSession(item, { ...plan, steps: [first, last] },
  { brain: { provider: fakeProvider([]), effort: 'low', now: () => new Date(0), record: () => {} }, lookup: { entries: () => [] } });

it('STEP: a spoken stop option is an answer in the session and explicit stops still end it', { meta: { guards: ['R367.149'] } }, async () => {
  const session = trafficSession();
  const next = session.send({ type: 'child', text: 'red' });
  const stop = session.send({ type: 'child', text: 'stop' });
  await next;
  expect((await stop).lines[0]?.reason).toBe('closing');
  expect((await trafficSession({ ...traffic, options: undefined }).send({ type: 'child', text: 'stop' })).lines[0]?.reason).toBe('early_right');
  const stepOnly = trafficSession({ ...traffic, options: undefined, correctAnswer: 'go' });
  await stepOnly.send({ type: 'child', text: 'red' });
  expect((await stepOnly.send({ type: 'child', text: 'stop' })).lines[0]?.reason).toBe('closing');
  expect((await trafficSession().send({ type: 'child', text: 'please stop' })).state.status).toBe('ended_stopped');
  expect((await trafficSession().send({ type: 'stop' })).state.status).toBe('ended_stopped');
});
