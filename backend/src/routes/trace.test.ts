import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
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
    const db = openDb(':memory:');
    const provider = fakeProvider([graded]);
    const hangingFetch: typeof fetch = (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
    const app = await buildServer({
      config: testConfig({ PHOENIX_URL: 'http://127.0.0.1:6006', PHOENIX_API_KEY: 'px-key-1234', PHOENIX_PROJECT: 'tutor-dev' }),
      db, brainFor: () => ({ provider, effort: 'low' }), pickBrain: (c) => ({ provider, effort: c.effort }),
    }, { tracing: { fetcher: hangingFetch, timeoutMs: 20, intervalMs: 60_000 } });
    try {
      const res = await app.inject({ method: 'POST', url: '/api/grade', payload: { image: photo, mime: 'image/jpeg', subject: 'math' } });
      expect(res.statusCode).toBe(200);
      expect((await app.inject({ url: '/api/trace/status' })).json()).toMatchObject({ enabled: true, waiting: 1, clearing: false });
    } finally { await app.close(); }
  });
});
