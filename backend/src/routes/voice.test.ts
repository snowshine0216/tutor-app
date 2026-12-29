import { resolveProfile } from '@tutor/shared';
import { OFF } from '../figures/feature';
import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { readingFor, voiceTools } from './voice';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { recentUsage } from '../usage/ledger';
import { saveSettings } from '../settings/repo';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { pcmFromWav } from '../voice/wav';
import { fakeVoice } from '../voice/fake-provider';
import type { AppDeps } from '../deps';

const setup = (voice: AppDeps['voice'], env: Record<string, string> = {}) => {
  const db = openDb(':memory:');
  const deps: AppDeps = { config: testConfig(env), db, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }), voice };
  return { db, app: buildServer(deps) };
};

describe('POST /api/speak (Doubao read-aloud)', () => {
  it('returns 24 kHz WAV with the voice and speed from Settings, and logs a voice usage row', async () => {
    const f = fakeVoice();
    const { db, app } = setup(() => f.provider);
    saveSettings(db, { ...DEFAULT_SETTINGS, voice: 'zh_female_xiaohe_uranus_bigtts', speed: 10 });
    const res = await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: '你真棒！' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('audio/wav');
    const wav = pcmFromWav(res.rawPayload);
    expect([wav.sampleRate, wav.pcm.length]).toEqual([24000, 960]);
    expect(f.opened[0]).toMatchObject({ voice: 'zh_female_xiaohe_uranus_bigtts', speed: 10 });
    expect(recentUsage(db, 5)).toEqual([expect.objectContaining({
      kind: 'voice', provider: 'doubao', purpose: 'speak', currency: 'CNY', meta: { reply: '你真棒！' },
    })]);
  });
  it('the same text again comes from the cache: no second voice call, no second cost row', async () => {
    const f = fakeVoice();
    const { db, app } = setup(() => f.provider);
    const a = await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: '让我仔细看看…' } });
    const b = await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: '让我仔细看看…' } });
    expect(a.headers['x-cache']).toBe('miss');
    expect(b.headers['x-cache']).toBe('hit');
    expect(pcmFromWav(b.rawPayload).pcm.equals(a.rawPayload.subarray(44))).toBe(true);
    expect(b.rawPayload.readUInt32LE(40)).toBe(960);
    expect(f.said).toHaveLength(1);
    expect(recentUsage(db, 5)).toHaveLength(1);
  });
  it('503 naming the missing key', async () => {
    const { app } = setup(() => ({ missing: 'DOUBAO_API_KEY' }));
    const res = await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: 'hi' } });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ code: 'provider_unavailable', missing: 'DOUBAO_API_KEY' });
  });
  it('400 for empty or very long text; 502 when the voice service fails', async () => {
    const { app } = setup(() => fakeVoice({ fail: 'boom' }).provider);
    expect((await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: '' } })).statusCode).toBe(400);
    expect((await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: 'x'.repeat(801) } })).statusCode).toBe(400);
    expect((await (await app).inject({ method: 'POST', url: '/api/speak', payload: { text: 'hi' } })).statusCode).toBe(502);
  });
});

describe('/ws/voice relay', () => {
  // Collect every frame from the first one: the server speaks as soon as the socket opens.
  const connect = async (server: Awaited<ReturnType<typeof buildServer>>) => {
    const json: Array<Record<string, unknown>> = []; const bin: Buffer[] = [];
    const ws = await server.injectWS('/ws/voice', { headers: { host: 'localhost:8787' } }, { // a browser always sends Host
      onInit: (w) => w.on('message', (d, isBin) => { if (isBin) bin.push(d as Buffer); else json.push(JSON.parse(d.toString())); }),
    });
    return { ws, json, bin };
  };
  const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); };

  it('opens a session with Settings, relays text and audio, closes the session when the browser leaves', async () => {
    const f = fakeVoice();
    const { db, app } = setup(() => f.provider, { TUTOR_FOLLOWUP_ENABLED: '1' });
    saveSettings(db, { ...DEFAULT_SETTINGS, childName: '小雨' });
    const server = await app;
    await server.ready();
    const c = await connect(server);
    await until(() => c.json.length > 0);
    expect(c.json[0]).toEqual({ type: 'ready', sessionId: 'fake-session' });
    expect(f.opened[0].instructions).toContain('小雨');
    expect(f.opened[0].tools?.map((t) => t.name)).toEqual(['check_homework', 'make_practice', 'get_learner_summary', 'record_attempt', 'show_writing', 'read_sheet_text', 'get_method']);
    c.ws.send(Buffer.alloc(640, 1));
    c.ws.send(JSON.stringify({ type: 'say', text: '你好' }));
    await until(() => c.bin.length >= 2);
    expect(Buffer.concat(c.bin).length).toBe(960);
    expect(f.audio).toHaveLength(1);
    expect(recentUsage(db, 5)).toEqual([expect.objectContaining({ purpose: 'voice', kind: 'voice' })]);
    c.ws.terminate();
    await until(() => f.closed() > 0);
    expect(f.closed()).toBe(1);
  });
  it('B2 (R53): declares make_video only when 视频小演示 is on and the video service is configured', async () => {
    const f = fakeVoice();
    const { db, app } = setup(() => f.provider, { TUTOR_FOLLOWUP_ENABLED: '1', DASHSCOPE_API_KEY: 'fake-key', HAPPY_WAN_WORKSPACE_ID: 'test-workspace' });
    saveSettings(db, { ...DEFAULT_SETTINGS, videoDemos: true });
    const server = await app;
    await server.ready();
    const c = await connect(server);
    await until(() => c.json.length > 0);
    expect(f.opened[0].tools?.map((t) => t.name)).toContain('make_video');
    c.ws.terminate();
  });
  it('tells the browser which key is missing and closes', async () => {
    const { app } = setup(() => ({ missing: 'DOUBAO_API_KEY' }), { TUTOR_FOLLOWUP_ENABLED: '1' });
    const server = await app;
    await server.ready();
    const c = await connect(server);
    await until(() => c.json.length > 0);
    expect(c.json[0]).toEqual({ type: 'error', code: 'provider_unavailable', missing: 'DOUBAO_API_KEY' });
  });
});

describe('voiceTools video (review #1)', () => {
  it('re-reads 视频小演示 on every request: off mid-conversation means no paid clip', { meta: { guards: ['R55.1'] } }, async () => {
    const { db } = setup(() => fakeVoice().provider);
    saveSettings(db, { ...DEFAULT_SETTINGS, videoDemos: true });
    const started: string[] = [];
    const video = { start: async (topic: string) => { started.push(topic); return { id: 't1', topic, status: 'PENDING' } as never; }, poll: async () => null };
    const deps = { config: testConfig({}), db, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) } as unknown as AppDeps;
    const tools = voiceTools({ ...deps, figures: OFF }, { ...DEFAULT_SETTINGS, videoDemos: true }, resolveProfile(), video);
    saveSettings(db, { ...DEFAULT_SETTINGS, videoDemos: false });
    await expect(tools.video?.('凑十法')).rejects.toThrow('video_off');
    expect(started).toEqual([]);
  });
});

describe('readingFor privacy', () => {
  it('figure.attach: the voice payload is an allowlist: no image data, path, figure ref or private map reaches the provider', { meta: { guards: ['R185.3'] } }, () => {
    const page = {
      lesson: { id: 'lesson-1', subject: 'math', questions: [{ n: 1, sentence: '数一数，有几个正方体？', answer: '4', check: { kind: 'none' } }] },
      turns: [{ n: 1, question: '这题怎么做', a: '先数一层' }],
      recorded: new Map([[1, 'attempt-123']]), solved: new Map([[1, '4']]),
      figures: { 1: 'fig_0123456789abcdef' }, figureRef: 'fig_secret', image: 'iVBORw0KGgoAAAANSUhEUg', imagePath: '/data/figures/fig_secret.png', crop: { base64: 'AAAA' },
      visualOccurrences: [{ occ: 1, visual: true }], visual: { 1: true }, occ: 1, // review #4: the visual map is private too
    };
    const text = readingFor(page as never, 1);
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(['at', 'lesson', 'turns']);
    for (const secret of ['fig_', 'iVBOR', '/data/', 'AAAA', 'attempt-123', 'imagePath', 'figureRef', 'crop', 'visual', 'occ']) expect(text).not.toContain(secret);
    expect(JSON.parse(text).lesson.questions[0]).not.toHaveProperty('answer');
  });

  it('figure.extract: figure regions stay on the page; the voice payload never carries them', () => {
    const figure = { kind: 'diagram', regions: [{ x: 0.123, y: 0.2, w: 0.5, h: 0.3 }] };
    const page = { lesson: { id: 'l', subject: 'math', questions: [{ n: 1, sentence: '数一数？', figure }] }, turns: [] };
    const text = readingFor(page as never, 1);
    expect(text).not.toContain('figure');
    expect(text).not.toContain('0.123');
  });
});

describe('readingFor (拍照读题 page for the voice model)', () => {
  it('H2 (R70): spells the numbers inside the page\'s English text', { meta: { guards: ['R70.5', 'R75.3'] } }, () => {
    const page = { lesson: { subject: 'english', questions: [{ n: 1, sentence: 'I have 8 cards.', answer: '8', check: { kind: 'none' } }] }, turns: [{ question: '这句什么意思', reply: '我有 8 张卡片', a: '我有 8 张卡片' }] };
    const r = JSON.parse(readingFor(page as never));
    expect(r.lesson.questions[0].sentence).toBe('I have eight cards.');
    expect(r.lesson.questions[0]).not.toHaveProperty('answer'); // D66: the voice model never gets the key
    expect(JSON.parse(readingFor(page as never, 1)).at).toBe(1); // D70: the question on screen
    expect(JSON.parse(readingFor(page as never))).not.toHaveProperty('at');
    expect(r.turns[0].a).toBe('我有 8 张卡片');
  });
});
