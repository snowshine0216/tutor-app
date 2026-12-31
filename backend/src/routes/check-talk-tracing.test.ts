import { rmSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import type { TeachItem } from '@tutor/shared';
import type { BrainProvider } from '../brain/types';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { readAnswer } from '../teach/reader';
import { speakTurn } from '../teach/speaker';
import { testConfig } from '../test-config';
import { startFakePhoenix, type FakePhoenix } from '../tracing/fake-server';
import { startTracingLoop } from '../tracing/loop';
import { type UsageRow } from '../usage/ledger';
import { fakeVoice, FAKE_USAGE } from '../voice/fake-provider';
import { grade, plan } from './check-talk-fixture';
import { speechStub, wavBase64 } from './dictation-test-helpers';

const PLANTED_KEY = 'fake-dash-alpha';
const DIARY_SECRET = '日记秘密今天去了动物园九九';
const DIARY_FIXED = '日记秘密今天去了动物园久久';

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

const teachBrain = (say: string): BrainProvider => ({
  id: 'qwen', model: 'qwen3.8-flash',
  complete: async (req) => {
    const usage = { inputTokens: 20, cachedInputTokens: 0, outputTokens: 10 };
    if (req.prompt.includes('计划规则：')) return { text: plan, usage, latencyMs: 10 };
    if (req.prompt.includes('从孩子的回复中原样摘录她给出的答案')) return { text: '{"said":null}', usage, latencyMs: 10 };
    if (req.prompt.includes('用一句话直接回答她的问题')) return { text: JSON.stringify({ say }), usage, latencyMs: 10 };
    return { text: grade, usage, latencyMs: 10 };
  },
});

const startPhoenix = async (db: ReturnType<typeof openDb>, config: ReturnType<typeof testConfig>) => {
  const fx: FakePhoenix = await startFakePhoenix({ apiKey: 'fake-px-t175', project: 'tutor-dev' });
  cleanups.push(() => fx.close());
  const loopConfig = testConfig({ ...configEnv(config), PHOENIX_URL: fx.url, PHOENIX_API_KEY: 'fake-px-t175', PHOENIX_PROJECT: 'tutor-dev' });
  const loop = startTracingLoop({ db, config: loopConfig, tracing: loopConfig.tracing!, intervalMs: 60_000, timeoutMs: 1_000 });
  cleanups.push(() => loop.stop());
  return { fx, loop };
};

const configEnv = (config: ReturnType<typeof testConfig>) => ({
  DASHSCOPE_API_KEY: PLANTED_KEY,
  DEEPSEEK_API_KEY: config.keys.deepseek ?? undefined,
});

const setupTalk = async (say = '先看看个位上的数哦。') => {
  const config = testConfig({
    TUTOR_FOLLOWUP_ENABLED: undefined, DASHSCOPE_API_KEY: PLANTED_KEY,
    PHOENIX_URL: undefined, PHOENIX_API_KEY: undefined, PHOENIX_PROJECT: undefined,
  });
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const provider = teachBrain(say);
  const brainFor = () => ({ provider, effort: 'off' as const });
  const app = await buildServer({ config, db, brainFor, pickBrain: brainFor, voice: () => voice.provider, speech: () => speechStub(DIARY_SECRET) });
  cleanups.push(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const ph = await startPhoenix(db, config);
  const post = async (url: string, payload: object) => {
    const r = await app.inject({ method: 'POST', url, payload });
    expect(r.statusCode).toBe(200);
    return r.json();
  };
  return { app, db, voice, post, ...ph };
};

const openReadyTalk = async (h: Awaited<ReturnType<typeof setupTalk>>) => {
  const reading = await h.post('/api/grade', { image: 'test-photo', forCheck: true });
  await h.post('/api/check/confirm', { checkId: reading.checkId, edits: {} });
  await expect.poll(async () => (await h.post('/api/check/talk/start', { checkId: reading.checkId, item: 0 })).kind).toBe('turn');
  const { session } = await h.post('/api/check/talk/start', { checkId: reading.checkId, item: 0 });
  return { checkId: reading.checkId as string, worksheetId: reading.worksheetId as string, session: session as string };
};

const connectMic = async (h: Awaited<ReturnType<typeof setupTalk>>, checkId: string, session: string) => {
  const frames: unknown[] = [];
  const ws = await h.app.injectWS(`/ws/check-talk?checkId=${checkId}&item=0&session=${session}`, {
    headers: { host: 'localhost' },
  }, { onInit: s => s.on('message', (data, binary) => frames.push(binary ? data : JSON.parse(data.toString()))) });
  cleanups.push(() => { ws.terminate(); });
  await vi.waitFor(() => expect(frames).toEqual([{ type: 'ready' }]));
  return { ws, frames };
};

const emitSpeech = (on: ReturnType<ReturnType<typeof fakeVoice>['emit']>) => {
  on.speechStarted?.();
  on.userText?.('不', false);
  on.transcript?.('  不够  ', 'u1');
  on.transcript?.('不够', 'u1');
  on.transcript?.('   ', 'u2');
  on.asrFailed?.();
  on.audio?.(Buffer.alloc(640));
  on.usage?.(FAKE_USAGE);
  on.transcript?.('是5呀', 'u3');
};

const assertReplayRefused = async (h: Awaited<ReturnType<typeof setupTalk>>) => {
  const asrIds = (h.db.prepare("SELECT id FROM usage WHERE purpose = 'teach-asr' ORDER BY id").all() as Array<{ id: number }>).map(r => r.id);
  expect(asrIds).toHaveLength(2);
  for (const id of asrIds) {
    const trace = (await h.app.inject({ method: 'GET', url: `/api/trace/${id}` })).json();
    expect(trace.hasPrompt).toBe(false);
    expect((await h.app.inject({ method: 'POST', url: `/api/trace/${id}/replay` })).statusCode).toBe(410);
  }
};

const assertAsrSpans = (h: Awaited<ReturnType<typeof setupTalk>>, session: string, worksheetId: string) => {
  const asrSpans = h.fx.storedSpans().filter(s => s.name === 'teach-asr')
    .sort((a, b) => a.attributes['llm.token_count.total'] - b.attributes['llm.token_count.total']);
  expect(asrSpans).toHaveLength(2);
  expect(asrSpans[0].attributes).toMatchObject({ 'input.value': '是5呀', 'llm.token_count.total': 0, 'session.id': session, metadata: { turns: [{ who: 'child', text: '是5呀' }], worksheetId } });
  expect(asrSpans[1].attributes).toMatchObject({ 'input.value': '不够', 'session.id': session, metadata: { turns: [{ who: 'child', text: '不够' }], worksheetId } });
};

const assertUnifiedSpans = (h: Awaited<ReturnType<typeof setupTalk>>, session: string, worksheetId: string) => {
  const spans = h.fx.storedSpans();
  for (const name of ['teach-asr', 'teach-read', 'teach-speak']) {
    const match = spans.filter(s => s.name === name);
    expect(match.length, name).toBeGreaterThanOrEqual(1);
    for (const s of match) {
      expect(s.attributes['session.id'], name).toBe(session);
      expect(s.attributes.metadata.worksheetId, name).toBe(worksheetId);
    }
  }
};

const assertStandaloneDefaults = async () => {
  const rows: UsageRow[] = [];
  const item: TeachItem = { id: 'ws-standalone', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5' };
  const brain = { provider: teachBrain('先看看个位。'), effort: 'off' as const, record: (r: UsageRow) => rows.push(r), now: () => new Date(1000) };
  await readAnswer(brain, '够减吗？', '不太够');
  await speakTurn(brain, {
    source: 'model', planText: '先看个位。', item, childText: '为什么？', reason: 'question', language: 'zh',
    currentStep: { goal: '看个位', question: '够减吗？', hint: '比一比？', check: { kind: 'accepted', accepted: ['不够'] }, hintCheck: { kind: 'accepted', accepted: ['小'] }, together: '不够。' },
    returnQuestion: '够减吗？', noteState: 'none', understandingDone: false,
  });
  expect(rows.find(r => r.purpose === 'teach-read')).toMatchObject({ ref: '' });
  expect(rows.find(r => r.purpose === 'teach-read')?.meta).not.toHaveProperty('worksheetId');
  expect(rows.find(r => r.purpose === 'teach-speak')).toMatchObject({ ref: 'ws-standalone' });
  expect(rows.find(r => r.purpose === 'teach-speak')?.meta).not.toHaveProperty('worksheetId');
};

const assertPrivacySpans = (h: Awaited<ReturnType<typeof setupTalk>>) => {
  const body = h.fx.rawBodies().join('');
  expect(body).not.toContain(PLANTED_KEY);
  expect(body).not.toContain(DIARY_SECRET);
  expect(body).not.toContain(DIARY_FIXED);
  const dictSpans = h.fx.storedSpans().filter(s => s.name.startsWith('dictation'));
  expect(dictSpans.length).toBeGreaterThanOrEqual(1);
  for (const s of dictSpans) expect([s.attributes['input.value'], s.attributes['output.value']]).toEqual(['', '']);
  const speakSpans = h.fx.storedSpans().filter(s => s.name === 'teach-speak');
  expect(speakSpans).toHaveLength(1);
  expect(speakSpans[0].attributes['output.value']).toContain('[redacted]');
};

it('ASR: buffers final transcripts once, flushes trailing turn on close, exports spans and refuses replay', async () => {
  const h = await setupTalk();
  const { checkId, worksheetId, session } = await openReadyTalk(h);
  const { ws } = await connectMic(h, checkId, session);
  emitSpeech(h.voice.emit());
  ws.terminate();
  await vi.waitFor(() => expect(h.voice.closed()).toBe(1));
  await h.loop.runOnce();
  assertAsrSpans(h, session, worksheetId);
  await assertReplayRefused(h);
});

it('SESSION: unifies session.id and metadata.worksheetId across teach-asr, teach-read and teach-speak while keeping standalone defaults', async () => {
  const h = await setupTalk();
  const { checkId, worksheetId, session } = await openReadyTalk(h);
  const { ws } = await connectMic(h, checkId, session);
  h.voice.emit().transcript?.('不够', 'u1');
  h.voice.emit().usage?.(FAKE_USAGE);
  ws.terminate();
  await vi.waitFor(() => expect(h.voice.closed()).toBe(1));
  await h.post('/api/check/talk/event', { checkId, item: 0, session, event: { type: 'child', text: '我画完以后在草稿纸上写了不够' } });
  await h.post('/api/check/talk/event', { checkId, item: 0, session, event: { type: 'child', text: '为什么不用 3 减？' } });
  await h.loop.runOnce();
  assertUnifiedSpans(h, session, worksheetId);
  await assertStandaloneDefaults();
});

it('PRIVACY: keeps Diary dictation text-redacted in Phoenix and scrubs configured keys from teach spans', async () => {
  const h = await setupTalk(`先看看个位。${PLANTED_KEY}`);
  const { checkId, session } = await openReadyTalk(h);
  await h.post('/api/check/talk/event', { checkId, item: 0, session, event: { type: 'child', text: '为什么不用 3 减？' } });
  const dict = await h.post('/api/dictation', { audio: wavBase64(1) });
  expect(dict.text).toBe(DIARY_SECRET);
  await h.loop.runOnce();
  assertPrivacySpans(h);
});
