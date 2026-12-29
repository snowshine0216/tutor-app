import { resolveProfile } from '@tutor/shared';
import { judgingPage, openJudgingRelay } from './reading-judging-fixture';
import { chatNotes } from './note-lookup';
import { OFF } from '../figures/feature';
// T128 (READ, VOICE, ONCE, SAFE): /ws/voice route tests for no-notes reading, get_method, wrong answers and shared caches.
import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import type { BrainProvider, CompleteRequest } from '../brain/types';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';
import { done, listen } from './learning-support';
import { ALL, bushi, clock, CHINESE, ENGLISH, make, MATH_CN, beVerb } from './reading-notes-fixtures';

const pickJson = (id: number | null) => JSON.stringify({ items: [{ i: 0, notes: id ? [id] : [] }] });
const waitFor = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 10)); };

const makePicker = (pickTopic: string | null | 'throw' | 'missing', ids: Map<string, number>, picks: CompleteRequest[]): BrainProvider | null => {
  if (pickTopic === 'missing') return null;
  return {
    ...fakeProvider(['']),
    complete: async (req) => {
      picks.push(req);
      if (pickTopic === 'throw') throw new Error('pick down');
      return { text: pickJson(pickTopic ? (ids.get(pickTopic) ?? null) : null), usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, latencyMs: 1 };
    },
  };
};

const open = async (gradingReplies: string[], pickTopic: string | null | 'throw' | 'missing') => {
  const db = openDb(':memory:');
  const grading = fakeProvider(gradingReplies, 'qwen3.8-flash');
  const voice = fakeVoice();
  const picks: CompleteRequest[] = [];
  const ids = new Map<string, number>();
  const practice = makePicker(pickTopic, ids, picks);
  const deps = {
    db, voice: () => voice.provider, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), pickBrain: () => ({ missing: 'X' }),
    brainFor: (slot: string) => (slot === 'grading' ? { provider: grading, effort: 'off' as const } : practice ? { provider: practice, effort: 'low' as const } : { missing: 'DEEPSEEK_API_KEY' }),
  };
  const app = await buildServer(deps);
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  for (const k of ALL) ids.set(k.topic, (await post('/api/knowledge', k)).json().id);
  return { db, app, grading, voice, picks, post, deps };
};

const legacy = (ctx: Awaited<ReturnType<typeof open>>, sheet: object, id: string, autoNext = false) => {
  const page = judgingPage(sheet, id);
  const { notes } = chatNotes({ ...ctx.deps, figures: OFF }, page, resolveProfile({}));
  return openJudgingRelay(ctx.db, ctx.voice, page, { notes, autoNext });
};

const checkWrongSubject = async (pageJson: object, topic: string, answer: string, expected: string | null) => {
  const ctx = await open([JSON.stringify(pageJson)], topic);
  const { id } = (await ctx.post('/api/read', { image: topic })).json();
  const relay = await legacy(ctx, pageJson, id);
  try {
    await waitFor(() => ctx.voice.opened.length > 0);
    ctx.voice.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 1, answer } }]);
    await waitFor(() => ctx.voice.raw.length > 0);
    const raw = JSON.stringify(ctx.voice.raw);
    if (expected) expect(raw).toContain(expected);
    else { expect(raw).not.toContain('"notes"'); expect(ctx.picks).toHaveLength(0); }
  } finally { await relay.onClose(); await done(ctx.app, ctx.db); }
};

describe('/ws/voice notes only when explaining', () => {
  it('READ: opening /ws/voice, focus and next_question carry no notes and make no pick call', { meta: { guards: ['R330.42'] } }, async () => {
    const ctx = await open([JSON.stringify(MATH_CN)], '凑十法');
    const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
    const { socket } = await listen(ctx.app, `/ws/voice?reading=${id}&q=1&auto=1`);
    try {
      await waitFor(() => ctx.voice.opened.length > 0);
      socket.send(JSON.stringify({ type: 'focus', n: 2 }));
      await waitFor(() => ctx.voice.updates.length > 0);
      ctx.voice.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 2, answer: 'x' } }]);
      await waitFor(() => ctx.voice.raw.length > 0);
      for (const text of [ctx.voice.opened[0].instructions, ...ctx.voice.updates]) {
        for (const k of ALL) expect(text).not.toContain(k.note);
      }
      expect(ctx.picks).toHaveLength(0);
    } finally { socket.terminate(); await done(ctx.app, ctx.db); }
  });

  it('READ: a real next_question moves on without a pick call or a note', { meta: { guards: ['R331.19'] } }, async () => {
    const ctx = await open([JSON.stringify(ENGLISH)], beVerb.topic);
    const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
    const relay = await legacy(ctx, ENGLISH, id, true);
    try {
      await waitFor(() => ctx.voice.opened.length > 0);
      ctx.voice.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'b. is' } }]);
      await waitFor(() => ctx.voice.raw.length === 1);
      ctx.voice.emit().toolCalls?.([{ callId: 'c2', name: 'next_question', args: {} }]);
      await waitFor(() => ctx.voice.raw.length === 2);
      const sent = JSON.stringify([ctx.voice.raw, ctx.voice.updates]);
      expect(sent).toContain('Who is your father?');
      expect(ALL.filter((k) => sent.includes(k.note))).toEqual([]);
      expect(ctx.picks).toHaveLength(0);
    } finally { await relay.onClose(); await done(ctx.app, ctx.db); }
  });

  it('READ: opening Talk /ws/voice carries no notes and makes no pick call', { meta: { guards: ['R330.43'] } }, async () => {
    const ctx = await open([], '凑十法');
    const { socket } = await listen(ctx.app, '/ws/voice');
    try {
      await waitFor(() => ctx.voice.opened.length > 0);
      for (const k of ALL) expect(ctx.voice.opened[0].instructions).not.toContain(k.note);
      expect(ctx.picks).toHaveLength(0);
    } finally { socket.terminate(); await done(ctx.app, ctx.db); }
  });

  it('VOICE: reading get_method via /ws/voice returns only the question notes, excluding other subjects and questions', { meta: { guards: ['R330.44'] } }, async () => {
    const ctx = await open([JSON.stringify(MATH_CN)], '凑十法');
    const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
    const { socket } = await listen(ctx.app, `/ws/voice?reading=${id}&q=1`);
    try {
      await waitFor(() => ctx.voice.opened.length > 0);
      ctx.voice.emit().toolCalls?.([{ callId: 'm1', name: 'get_method', args: {} }]);
      await waitFor(() => ctx.voice.raw.length > 0);
      const text = JSON.stringify(ctx.voice.raw);
      expect(text).toContain(make.note);
      for (const other of [clock.note, beVerb.note, bushi.note]) expect(text).not.toContain(other);
      expect(ctx.picks[0].prompt).not.toContain('am is are');
      expect(ctx.picks[0].prompt).not.toContain('木字旁');
    } finally { socket.terminate(); await done(ctx.app, ctx.db); }
  });

  it('VOICE: reading check_answer wrong via /ws/voice includes notes for English and Chinese and never for math', { meta: { guards: ['R330.45'] } }, async () => {
    await checkWrongSubject(ENGLISH, 'am is are', 'a. am', beVerb.note);
    await checkWrongSubject(CHINESE, '木字旁', '草字头', bushi.note);
    await checkWrongSubject(MATH_CN, '凑十法', '12', null);
  });

  it('ONCE: typed /api/read/ask followed by voice get_method on the same reading page makes one pick', { meta: { guards: ['R330.46'] } }, async () => {
    const ctx = await open([JSON.stringify(MATH_CN), '{"reply":"先凑十？"}'], '凑十法');
    const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
    await ctx.post('/api/read/ask', { id, n: 1, question: '怎么做？' });
    const { socket } = await listen(ctx.app, `/ws/voice?reading=${id}&q=1`);
    try {
      await waitFor(() => ctx.voice.opened.length > 0);
      ctx.voice.emit().toolCalls?.([{ callId: 'm1', name: 'get_method', args: { n: 1 } }]);
      await waitFor(() => ctx.voice.raw.length > 0);
      expect(JSON.stringify(ctx.voice.raw)).toContain(make.note);
      expect(ctx.picks).toHaveLength(1);
    } finally { socket.terminate(); await done(ctx.app, ctx.db); }
  });

  it('ONCE: repeated get_method calls on the same talk chat make one pick', { meta: { guards: ['R330.47'] } }, async () => {
    const ctx = await open([], '凑十法');
    const { socket } = await listen(ctx.app, '/ws/voice');
    try {
      await waitFor(() => ctx.voice.opened.length > 0);
      ctx.voice.emit().toolCalls?.([{ callId: 't1', name: 'get_method', args: { question: '8 + 5 = ?' } }]);
      await waitFor(() => ctx.voice.raw.length >= 1);
      ctx.voice.emit().toolCalls?.([{ callId: 't2', name: 'get_method', args: { question: '8 + 5 = ?' } }]);
      await waitFor(() => ctx.voice.raw.length >= 2);
      expect(ctx.picks).toHaveLength(1);
    } finally { socket.terminate(); await done(ctx.app, ctx.db); }
  });

  it('SAFE: /ws/voice get_method with missing practice key returns normal empty result without error', { meta: { guards: ['R330.48'] } }, async () => {
    const ctx = await open([JSON.stringify(MATH_CN)], 'missing');
    const { id } = (await ctx.post('/api/read', { image: 'photo' })).json();
    const { socket } = await listen(ctx.app, `/ws/voice?reading=${id}&q=1`);
    try {
      await waitFor(() => ctx.voice.opened.length > 0);
      ctx.voice.emit().toolCalls?.([{ callId: 'k1', name: 'get_method', args: {} }]);
      await waitFor(() => ctx.voice.raw.length > 0);
      const raw = JSON.stringify(ctx.voice.raw);
      expect(raw).not.toContain('"error"');
      expect(raw).toContain('我们学过');
    } finally { socket.terminate(); await done(ctx.app, ctx.db); }
  });

  it('SAFE: /ws/voice wrong check_answer with throwing pick still saves the mistake and sends result', { meta: { guards: ['R330.49'] } }, async () => {
    const ctx = await open([JSON.stringify(ENGLISH)], 'throw');
    const { id } = (await ctx.post('/api/read', { image: 'en' })).json();
    const relay = await legacy(ctx, ENGLISH, id);
    try {
      await waitFor(() => ctx.voice.opened.length > 0);
      ctx.voice.emit().toolCalls?.([{ callId: 'e1', name: 'check_answer', args: { n: 1, answer: 'a. am' } }]);
      await waitFor(() => ctx.voice.raw.length > 0);
      const saved = (await ctx.app.inject({ method: 'GET', url: '/api/attempts?result=wrong' })).json();
      expect(saved.total).toBe(1);
      const payload = ctx.voice.raw[0] as { items: [{ content: [{ text: string }] }] };
      expect(JSON.parse(payload.items[0].content[0].text)).toMatchObject({ checked: true, right: false });
    } finally { await relay.onClose(); await done(ctx.app, ctx.db); }
  });
});
