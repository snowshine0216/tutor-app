import { describe, it, expect, afterEach } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { recentUsage } from '../usage/ledger';
import { fakeVoice, FAKE_USAGE, type FakeTurn } from '../voice/fake-provider';
import { pcmFromWav } from '../voice/wav';
import type { AppDeps } from '../deps';

const apps: Array<Awaited<ReturnType<typeof buildServer>>> = [];
afterEach(async () => { await Promise.all(apps.map((a) => a.close())); apps.length = 0; });

const boot = async (voice: AppDeps['voice']) => {
  const db = openDb(':memory:');
  const deps: AppDeps = { config: testConfig({}), db, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }), voice };
  const app = await buildServer(deps);
  apps.push(app);
  return { db, app };
};

const speakStream = (app: Awaited<ReturnType<typeof buildServer>>, text: string) =>
  app.inject({ method: 'POST', url: '/api/speak', payload: { text }, payloadAsStream: true });

const readChunk = (stream: NodeJS.ReadableStream): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const onData = (c: Buffer) => { stream.pause(); cleanup(); resolve(Buffer.from(c)); };
    const onErr = (e: Error) => { cleanup(); reject(e); };
    const cleanup = () => { stream.off('data', onData); stream.off('error', onErr); };
    stream.once('data', onData);
    stream.once('error', onErr);
  });

const readAll = (stream: NodeJS.ReadableStream): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    let parts: Buffer[] = [];
    stream.on('data', (c: Buffer) => { parts = [...parts, Buffer.from(c)]; });
    stream.once('end', () => resolve(Buffer.concat(parts)));
    stream.once('error', reject);
    stream.resume();
  });

const waitFor = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 5));
  expect(ok()).toBe(true);
};

const postHttp = (url: string, text: string, signal?: AbortSignal) =>
  fetch(`${url}/api/speak`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal });

const listen = async (voice: AppDeps['voice']) => {
  const { db, app } = await boot(voice);
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { db, app, url };
};

const closeWithin = async (app: Awaited<ReturnType<typeof buildServer>>, ms: number) => {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`app.close() hung past ${ms} ms`)), ms); });
  try { await Promise.race([app.close(), timeout]); } finally { clearTimeout(timer); }
  return Date.now() - started;
};

const readOne = async (res: Response) => {
  const reader = res.body!.getReader();
  const first = await reader.read();
  expect(first.done).toBe(false);
  return reader;
};

describe('POST /api/speak streaming (inject payloadAsStream)', () => {
  it('START: streams 24 kHz WAV with no Content-Length before the clip finishes', async () => {
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.started(); t.audio(Buffer.alloc(480, 1)); } });
    const { db, app } = await boot(() => f.provider);
    const res = await speakStream(app, '先听第一句');
    expect([res.statusCode, res.headers['content-type'], res.headers['x-cache']]).toEqual([200, 'audio/wav', 'miss']);
    expect(res.headers['content-length']).toBeUndefined();
    const s = res.stream();
    const first = await readChunk(s);
    expect(first.subarray(0, 4).toString()).toBe('RIFF');
    const rest = readAll(s);
    turn!.audio(Buffer.alloc(480, 2));
    turn!.done();
    turn!.usage(FAKE_USAGE);
    expect(Buffer.concat([first, await rest]).length).toBe(44 + 960);
    await waitFor(() => recentUsage(db, 5).length === 1);
  });

  it('ONCE: cache hit returns full WAV with Content-Length and x-cache hit', async () => {
    const f = fakeVoice();
    const { db, app } = await boot(() => f.provider);
    const miss = await app.inject({ method: 'POST', url: '/api/speak', payload: { text: '缓存一下' } });
    expect(miss.rawPayload.length).toBe(44 + 960);
    const hit = await app.inject({ method: 'POST', url: '/api/speak', payload: { text: '缓存一下' } });
    expect(hit.headers['x-cache']).toBe('hit');
    expect(Number(hit.headers['content-length'])).toBe(44 + 960);
    expect(pcmFromWav(hit.rawPayload).pcm.length).toBe(960);
    expect(recentUsage(db, 5)).toHaveLength(1);
  });

  it('ONCE: second request joins in progress from start with one provider call', async () => {
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.audio(Buffer.alloc(480, 1)); } });
    const { db, app } = await boot(() => f.provider);
    const r1 = await speakStream(app, '一起听');
    const r2 = await speakStream(app, '一起听');
    const b1 = readAll(r1.stream());
    const b2 = readAll(r2.stream());
    turn!.audio(Buffer.alloc(480, 2));
    turn!.done();
    turn!.usage(FAKE_USAGE);
    expect([(await b1).length, (await b2).length]).toEqual([44 + 960, 44 + 960]);
    expect(f.said).toHaveLength(1);
    await waitFor(() => recentUsage(db, 5).length === 1);
  });

  it('STOP: server shutdown completes promptly while a real socket reads a held clip', async () => {
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.started(); t.audio(Buffer.alloc(480, 1)); } });
    const { app, url } = await listen(() => f.provider);
    const res = await postHttp(url, '关机测试');
    const reader = await readOne(res);
    const elapsed = await closeWithin(app, 1000);
    apps.length = 0;
    await reader.cancel().catch(() => undefined);
    expect(elapsed).toBeLessThan(1000);
    expect(turn).not.toBeNull();
  });

  it('ONCE: client disconnecting before first audio settles the route and still caches once', async () => {
    let turn: FakeTurn | null = null; let sent = 0; let closed = false;
    const f = fakeVoice({ pace: (t) => { turn = t; } });
    const { db, app } = await boot(() => f.provider);
    app.addHook('onRequest', (req, reply, done) => { if (req.url === '/api/speak') reply.raw.once('close', () => { closed = true; }); done(); });
    app.addHook('onSend', (req, _reply, payload, done) => { if (req.url === '/api/speak') sent += 1; done(null, payload); });
    const url = await app.listen({ port: 0, host: '127.0.0.1' });
    const ac = new AbortController();
    const pending = postHttp(url, '提前断开', ac.signal).catch(() => null);
    await waitFor(() => Boolean(turn));
    ac.abort();
    expect(await pending).toBeNull();
    await waitFor(() => closed);
    turn!.audio(Buffer.alloc(480, 1)); turn!.done(); turn!.usage(FAKE_USAGE);
    await waitFor(() => recentUsage(db, 5).length === 1);
    const cache = (await app.inject({ method: 'GET', url: '/api/speak/cache' })).json() as { entries: number };
    expect([sent, cache.entries]).toEqual([0, 1]);
  });

  it('FAIL: provider error after first audio rejects client read and caches nothing', async () => {
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.started(); t.audio(Buffer.alloc(480, 1)); } });
    const { app, url } = await listen(() => f.provider);
    const res = await postHttp(url, '中途失败');
    const reader = await readOne(res);
    turn!.error('mid-clip boom');
    await expect(reader.read()).rejects.toThrow();
    const cache = (await app.inject({ method: 'GET', url: '/api/speak/cache' })).json() as { entries: number };
    expect(cache.entries).toBe(0);
  });
});
