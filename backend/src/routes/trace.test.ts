import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { downHarness, waitFor } from './trace-down-helper';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import type { AppDeps } from '../deps';

const graded = JSON.stringify({ subject: 'math', title: '加法', items: [
  { n: 1, question: '8 + 5 =', student_answer: '13', correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } },
] });
const photo = Buffer.from('a real photo').toString('base64');

const setup = async () => {
  const db = openDb(':memory:');
  const provider = fakeProvider([graded]);
  const deps: AppDeps = {
    config: testConfig({}), db,
    brainFor: () => ({ provider, effort: 'low' }),
    pickBrain: (c) => ({ provider, effort: c.effort }),
  };
  const app = await buildServer(deps);
  await app.inject({ method: 'POST', url: '/api/grade', payload: { image: photo, mime: 'image/jpeg', subject: 'math' } });
  return { app, provider, db };
};

describe('trace API (调用记录)', () => {
  it('lists calls, and one call has the full prompt, reply and photo', async () => {
    const { app } = await setup();
    const list = (await app.inject({ url: '/api/trace' })).json().rows;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ purpose: 'grade', model: 'deepseek-flash', effort: 'low', hasPrompt: true, imageCount: 1 });
    const one = (await app.inject({ url: `/api/trace/${list[0].id}` })).json();
    expect(one.prompt).toContain('Grade 1');
    expect(one.reply).toBe(graded);
    const img = await app.inject({ url: `/api/trace/image/${one.images[0]}` });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect(img.rawPayload.toString('base64')).toBe(photo);
  });
  it('404 for an unknown call or a bad photo name', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/api/trace/999' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/trace/image/..%2F..%2F.env' })).statusCode).toBe(404);
  });
  it('replay sends the same prompt and photo to the same model and logs purpose=replay', async () => {
    const { app, provider } = await setup();
    const [first] = (await app.inject({ url: '/api/trace' })).json().rows;
    const res = await app.inject({ method: 'POST', url: `/api/trace/${first.id}/replay` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ reply: graded });
    expect(provider.calls[1]).toMatchObject({ prompt: provider.calls[0].prompt, images: provider.calls[0].images, effort: 'low' });
    const rows = (await app.inject({ url: '/api/trace' })).json().rows;
    expect(rows[0]).toMatchObject({ purpose: 'replay', ref: String(first.id) });
  });
  it('clear removes prompts, replies and photos but keeps costs', async () => {
    const { app } = await setup();
    const res = await app.inject({ method: 'DELETE', url: '/api/trace' });
    expect(res.json()).toEqual({ calls: 1, photos: 1 });
    const [row] = (await app.inject({ url: '/api/trace' })).json().rows;
    expect(row).toMatchObject({ hasPrompt: false, imageCount: 0, cost: expect.any(Number) });
    expect((await app.inject({ method: 'POST', url: `/api/trace/${row.id}/replay` })).statusCode).toBe(410);
  });
  it('OFF: reports tracing status as off and keeps clearing unmarked when never enabled', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/api/trace/status' })).json()).toEqual({
      enabled: false, waiting: 0, skipped: 0, clearing: false, lastError: null,
    });
    await app.inject({ method: 'DELETE', url: '/api/trace' });
    expect((await app.inject({ url: '/api/trace/status' })).json()).toEqual({
      enabled: false, waiting: 0, skipped: 0, clearing: false, lastError: null,
    });
  });
  it('CLEAR: keeps clearing=true in status when tracing was previously enabled and is now off', async () => {
    const { initTraceExport } = await import('../tracing/state');
    const { app, db } = await setup();
    initTraceExport(db);
    await app.inject({ method: 'DELETE', url: '/api/trace' });
    expect((await app.inject({ url: '/api/trace/status' })).json()).toEqual({
      enabled: false, waiting: 0, skipped: 0, clearing: true, lastError: null,
    });
  });
  it('VOICE: voice rows expose turns, have hasPrompt=false and refuse replay with 410', async () => {
    const { recordUsage } = await import('../usage/ledger');
    const { app, db } = await setup();
    recordUsage(db, {
      ts: 1000, kind: 'voice', provider: 'doubao', model: 'seeduplex-test', purpose: 'voice',
      cost: 0, currency: 'CNY', ok: true, meta: { turns: [{ who: 'child', text: '你好' }, { who: 'tutor', text: '你真棒' }] },
    });
    const [latest] = (await app.inject({ url: '/api/trace' })).json().rows;
    expect(latest.hasPrompt).toBe(false);
    const full = (await app.inject({ url: `/api/trace/${latest.id}` })).json();
    expect(full.turns).toEqual([{ who: 'child', text: '你好' }, { who: 'tutor', text: '你真棒' }]);
    expect((await app.inject({ method: 'POST', url: `/api/trace/${latest.id}/replay` })).statusCode).toBe(410);
  });
  it('video rows with a prompt report hasPrompt=false and refuse replay with 410', async () => {
    const { recordUsage } = await import('../usage/ledger');
    const { app, db } = await setup();
    recordUsage(db, {
      ts: 1000, kind: 'video', provider: 'qwen', model: 'happywan', purpose: 'video',
      cost: 1.5, currency: 'CNY', ok: true, meta: { prompt: 'video prompt', estimated: true },
    });
    const [latest] = (await app.inject({ url: '/api/trace' })).json().rows;
    expect(latest.hasPrompt).toBe(false);
    expect((await app.inject({ method: 'POST', url: `/api/trace/${latest.id}/replay` })).statusCode).toBe(410);
  });
  it('DOWN: grading returns normally without waiting when Phoenix hangs or fails', async () => {
    const off = await buildServer({
      config: testConfig({}), db: openDb(':memory:'),
      brainFor: () => ({ provider: fakeProvider([graded]), effort: 'low' }), pickBrain: (c) => ({ provider: fakeProvider([graded]), effort: c.effort }),
    });
    const baseline = (await off.inject({ method: 'POST', url: '/api/grade', payload: { image: photo, mime: 'image/jpeg', subject: 'math' } })).json();
    await off.close();
    const h = await downHarness(graded);
    try {
      await h.triggerHang();
      const res = await h.app.inject({ method: 'POST', url: '/api/grade', payload: { image: photo, mime: 'image/jpeg', subject: 'math' } });
      expect([res.statusCode, h.inFlight() > 0, res.json()]).toEqual([200, true, baseline]);
      h.recover();
      await waitFor(async () => (await h.app.inject({ url: '/api/trace/status' })).json().waiting === 0);
      expect(h.stored().length).toBeGreaterThanOrEqual(2);
    } finally { await h.app.close(); }
  });
const readUnderstandJson = JSON.stringify({
  subject: 'math',
  questions: [{ sentence: 'There are 13 birds. 5 fly away. How many are left?', meaning: '有13只鸟飞走5只还剩几只？', prompt: '你能试试吗？', check: { kind: 'arith', expr: '13-5' }, answer: '8', keywords: [{ word: 'fly away', meaning: '飞走' }] }],
});

const openUnderstandVoice = async (app: Awaited<ReturnType<typeof downHarness>>['app']) => {
  const lesson = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'photo' } })).json();
  const start = (await app.inject({ method: 'POST', url: '/api/read/understand/start', payload: { id: lesson.id, n: 1 } })).json();
  const msgs: Array<Record<string, unknown>> = [];
  const ws = await app.injectWS(`/ws/read-understand?id=${lesson.id}&n=1&session=${start.session}`, { headers: { host: 'localhost:8787' } }, {
    onInit: (w) => w.on('message', (d, isBin) => { if (!isBin) msgs.push(JSON.parse(d.toString())); }),
  });
  await waitFor(() => msgs.some((m) => m.type === 'ready'));
  return ws;
};

  it('DOWN: a read-understand voice session runs and ends normally while Phoenix hangs, and its row arrives later', async () => {
    const { fakeVoice, FAKE_USAGE } = await import('../voice/fake-provider');
    const fv = fakeVoice();
    const h = await downHarness(readUnderstandJson, () => fv.provider);
    try {
      await h.triggerHang();
      const ws = await openUnderstandVoice(h.app);
      expect(h.inFlight()).toBeGreaterThan(0);
      fv.emit().usage?.(FAKE_USAGE);
      ws.terminate();
      h.recover();
      await waitFor(async () => (await h.app.inject({ url: '/api/trace/status' })).json().waiting === 0 && h.stored().some((s) => s.name === 'read-understand'));
      expect(h.stored().some((s) => s.name === 'read-understand')).toBe(true);
    } finally { await h.app.close(); }
  });
});
