import { resolveProfile } from '@tutor/shared';
import { collectJudgingRelay, judgingPage } from './reading-judging-fixture';
import { chatNotes } from './note-lookup';
import { OFF } from '../figures/feature';
// T128 (SAFE, ONCE): slow 4 s pick under relay 8 s deadline, and two chats sharing an in-flight pick.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import type { BrainProvider, CompleteRequest, CompleteResult } from '../brain/types';
import { QUESTION_PICK_MS } from '../memory/question-notes';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';
import type { ToolCall } from '../voice/seeduplex/events';
import type { VoiceEvents, VoiceOpen, VoiceProvider, VoiceSession } from '../voice/types';
import { done, listen } from './learning-support';
import { ALL, ENGLISH, make, MATH_CN } from './reading-notes-fixtures';

type SessionRecord = { opts: VoiceOpen; events: Partial<VoiceEvents>; raw: object[] };

const makeSession = (rec: SessionRecord, sessions: SessionRecord[]): VoiceSession => ({
  sendAudio: () => undefined,
  setMuted: () => undefined,
  interrupt: () => { rec.raw.push({ type: 'response.cancel' }); },
  say: () => undefined,
  sendRaw: (ev) => { rec.raw.push(ev); },
  updateInstructions: () => undefined,
  sessionId: () => `s-${sessions.indexOf(rec) + 1}`,
  close: async () => { rec.events.closed?.(); },
});

const multiVoice = () => {
  const sessions: SessionRecord[] = [];
  const provider: VoiceProvider = {
    id: 'doubao', model: 'seeduplex-test',
    open: async (opts, events) => {
      const rec: SessionRecord = { opts, events, raw: [] };
      sessions.push(rec);
      return makeSession(rec, sessions);
    },
  };
  return { provider, sessions };
};

const defer = <T>() => {
  let resolve: (v: T) => void = () => {};
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

const waitFor = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 5));
};

const slowAbortPicker = () => {
  const started = defer<void>();
  const provider: BrainProvider = {
    ...fakeProvider(['']),
    complete: (req: CompleteRequest) => {
      started.resolve();
      return new Promise<CompleteResult>((_, reject) => {
        req.signal?.addEventListener('abort', () => reject(new Error('Request was aborted.')));
      });
    },
  };
  return { provider, started: started.promise };
};

const openServer = async (pageJson: object, practice: BrainProvider, voice: VoiceProvider) => {
  const db = openDb(':memory:');
  const grading = fakeProvider([JSON.stringify(pageJson)], 'qwen3.8-flash');
  const deps = {
    db, voice: () => voice, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), pickBrain: () => ({ missing: 'X' }),
    brainFor: (slot: string) => (slot === 'grading' ? { provider: grading, effort: 'off' as const } : { provider: practice, effort: 'low' as const }),
  };
  const app = await buildServer(deps);
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  const ids = new Map<string, number>();
  for (const k of ALL) ids.set(k.topic, (await post('/api/knowledge', k)).json().id);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  return { db, app, id, ids, deps };
};

const hasTimeout = (msgs: Record<string, unknown>[]) =>
  msgs.some((m) => m.type === 'warning' && m.code === 'response_timeout');

const parsedTool = (raw: object[]) => {
  const payload = raw[0] as { items: [{ content: [{ text: string }] }] };
  return JSON.parse(payload.items[0].content[0].text) as Record<string, unknown>;
};

const legacy = (ctx: Awaited<ReturnType<typeof openServer>>, voice: ReturnType<typeof fakeVoice>) => {
  const page = judgingPage(ENGLISH, ctx.id);
  const { notes } = chatNotes({ ...ctx.deps, figures: OFF }, page, resolveProfile({}));
  return collectJudgingRelay(ctx.db, voice, page, { notes });
};

const checkSlowPick = async () => {
  const voice = fakeVoice();
  const { provider, started } = slowAbortPicker();
  const ctx = await openServer(ENGLISH, provider, voice.provider);
  const { relay, received } = await legacy(ctx, voice);
  try {
    await waitFor(() => voice.opened.length > 0);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    voice.emit().userText?.('uh maybe the first one?', true);
    voice.emit().toolCalls?.([{ callId: 'slow-c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } }]);
    await started;
    expect(ctx.db.prepare('SELECT count(*) AS n FROM attempts WHERE is_right = 0').get()).toEqual({ n: 1 });
    expect([voice.raw.length, hasTimeout(received)]).toEqual([0, false]);
    await vi.advanceTimersByTimeAsync(QUESTION_PICK_MS);
    await vi.waitFor(() => { expect(voice.raw.length).toBeGreaterThan(0); });
    expect(hasTimeout(received)).toBe(false);
    expect(parsedTool(voice.raw)).toMatchObject({ checked: true, right: false, notes: [{ topic: 'family words' }] });
  } finally { vi.useRealTimers(); await relay.onClose(); await done(ctx.app, ctx.db); }
};

const twoLookups: [string, ToolCall[]][] = [
  ['a wrong answer and get_method of one question', [{ callId: 'b1', name: 'check_answer', args: { n: 1, answer: 'a. am' } }, { callId: 'b2', name: 'get_method', args: { n: 1 } }]],
  ['get_method of two questions', [{ callId: 'b1', name: 'get_method', args: { n: 1 } }, { callId: 'b2', name: 'get_method', args: { n: 2 } }]],
];

const checkSlowBatch = async (_: string, calls: ToolCall[]) => {
  const voice = fakeVoice();
  const { provider, started } = slowAbortPicker();
  const ctx = await openServer(ENGLISH, provider, voice.provider);
  const { relay, received } = await legacy(ctx, voice);
  try {
    await waitFor(() => voice.opened.length > 0);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    voice.emit().userText?.('uh maybe the first one? why?', true);
    voice.emit().toolCalls?.(calls);
    await started;
    await vi.advanceTimersByTimeAsync(QUESTION_PICK_MS);
    await vi.waitFor(() => { expect(voice.raw.length).toBeGreaterThan(0); });
    expect(calls.filter((c) => !JSON.stringify(voice.raw).includes(c.callId))).toEqual([]);
    expect(hasTimeout(received)).toBe(false);
  } finally { vi.useRealTimers(); await relay.onClose(); await done(ctx.app, ctx.db); }
};

const deferredPicker = (gate: Promise<string>, picks: CompleteRequest[]): BrainProvider => ({
  ...fakeProvider(['']),
  complete: async (req) => {
    picks.push(req);
    return { text: await gate, usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, latencyMs: 1 };
  },
});

const checkSharedPick = async () => {
  const voice = multiVoice();
  const gate = defer<string>();
  const picks: CompleteRequest[] = [];
  const ctx = await openServer(MATH_CN, deferredPicker(gate.promise, picks), voice.provider);
  const [c1, c2] = await Promise.all([listen(ctx.app, `/ws/voice?reading=${ctx.id}&q=1`), listen(ctx.app, `/ws/voice?reading=${ctx.id}&q=1`)]);
  try {
    await waitFor(() => voice.sessions.length === 2);
    voice.sessions[0].events.toolCalls?.([{ callId: 'm1', name: 'get_method', args: { n: 1 } }]);
    await waitFor(() => picks.length === 1);
    voice.sessions[1].events.toolCalls?.([{ callId: 'm2', name: 'get_method', args: { n: 1 } }]);
    await new Promise((r) => setTimeout(r, 15));
    expect([picks.length, voice.sessions[0].raw.length, voice.sessions[1].raw.length]).toEqual([1, 0, 0]);
    gate.resolve(JSON.stringify({ items: [{ i: 0, notes: [ctx.ids.get('凑十法')] }] }));
    await waitFor(() => voice.sessions[0].raw.length === 1 && voice.sessions[1].raw.length === 1);
    expect([picks.length, JSON.stringify(voice.sessions[0].raw).includes(make.note), JSON.stringify(voice.sessions[1].raw).includes(make.note)]).toEqual([1, true, true]);
  } finally { c1.socket.terminate(); c2.socket.terminate(); await done(ctx.app, ctx.db); }
};

describe('/ws/voice slow and shared picks', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('SAFE: wrong check_answer whose pick takes 4 s saves the answer before the pick ends and never sends response_timeout', { meta: { guards: ['R330.56'] } }, checkSlowPick);

  it.each(twoLookups)('SAFE: one photo-page batch shares the 4 s limit: %s', { meta: { guards: ['R331.18'], cases: [
    '/ws/voice slow and shared picks SAFE: one photo-page batch shares the 4 s limit: a wrong answer and get_method of one question',
    '/ws/voice slow and shared picks SAFE: one photo-page batch shares the 4 s limit: get_method of two questions',
  ] } }, checkSlowBatch);

  it('ONCE: a second chat on the same page while the first is still picking shares the pick', { meta: { guards: ['R330.57'] } }, checkSharedPick);
});
