import { describe, it, expect, afterEach, vi } from 'vitest';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { FriendlyError } from '../brain/call';
import type { BrainProvider } from '../brain/types';
import type { AppDeps } from '../deps';
import { sendWithKeepAlive } from './keep-alive';

const reply = JSON.stringify({ items: [1, 2, 3, 4, 5, 6].map((l) => ({
  level: l, q_zh: l % 3 === 1 ? `9 + ${l} = ?` : l % 3 === 2 ? `□ + 1 = ${10 + l}` : `小猫有9条鱼，又得到${l}条，一共有几条？`, q_en: '', answer: String(9 + l), check: { kind: 'arith', expr: `9+${l}` }, choices: [],
})) });

const state: { apps: FastifyInstance[] } = { apps: [] };
const track = (app: FastifyInstance) => { state.apps = [...state.apps, app]; return app; };
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(state.apps.map((a) => a.close()));
  state.apps = [];
});

const deferred = <T>() => {
  const ref: { resolve?: (v: T) => void; reject?: (e: unknown) => void } = {};
  const promise = new Promise<T>((resolve, reject) => { ref.resolve = resolve; ref.reject = reject; });
  return { promise, resolve: (v: T) => ref.resolve?.(v), reject: (e: unknown) => ref.reject?.(e) };
};

const slowProvider = (gate: Promise<void>, text: string, onStart?: () => void): BrainProvider => ({
  id: 'deepseek', model: 'deepseek-flash',
  complete: async () => {
    onStart?.();
    await gate;
    return { text, usage: { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 500 }, latencyMs: 1234 };
  },
});

const setupPractice = async (provider: BrainProvider | null) => {
  const deps: AppDeps = {
    config: testConfig({}), db: openDb(':memory:'),
    brainFor: (slot) => (provider && slot === 'practice' ? { provider, effort: 'off' } : { missing: 'DEEPSEEK_API_KEY' }),
    pickBrain: () => ({ missing: 'X' }),
  };
  const app = track(await buildServer(deps));
  return app;
};

const makeLogger = (): { log: FastifyBaseLogger; logged: { errors: unknown[][] } } => {
  const logged: { errors: unknown[][] } = { errors: [] };
  const log: FastifyBaseLogger = {
    error: (...args: unknown[]) => { logged.errors = [...logged.errors, args]; },
    warn: () => undefined, info: () => undefined, debug: () => undefined,
    trace: () => undefined, fatal: () => undefined, silent: () => undefined,
    level: 'error', child: () => log,
  };
  return { log, logged };
};

const waitUntil = async (ok: () => boolean, left = 200): Promise<void> => {
  if (ok() || left <= 0) { expect(ok()).toBe(true); return; }
  await new Promise((r) => setTimeout(r, 5));
  return waitUntil(ok, left - 1);
};
const fakeTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
const readRemainder = async (reader: ReadableStreamDefaultReader<Uint8Array>, acc: Buffer[] = []): Promise<Buffer> => {
  const next = await reader.read();
  return next.done ? Buffer.concat(acc) : readRemainder(reader, [...acc, Buffer.from(next.value)]);
};
const postPractice = (app: FastifyInstance, payload: object) => app.inject({ method: 'POST', url: '/api/practice', payload });

type Connect = (url: string, ac: AbortController) => Promise<() => Promise<void>>;
const abortedRun = async (ms: number, connect: Connect, wasCleared: () => boolean) => {
  const [gate, started] = [deferred<unknown>(), deferred<void>()];
  const app = track(Fastify());
  app.post('/slow', (_req, rep) => { const sent = sendWithKeepAlive(rep, gate.promise, ms); started.resolve(); return sent; });
  const abort = await connect(`${await app.listen({ port: 0, host: '127.0.0.1' })}/slow`, new AbortController());
  await started.promise;
  await abort();
  await waitUntil(wasCleared);
  gate.reject(new FriendlyError('no_items', 'late after abort'));
  await new Promise((r) => setTimeout(r, 30));
};
// Drops the client mid-work, then fails the work: only the helper's own timer (found by its delay) counts as cleared.
const disconnect = async (ms: number, connect: Connect, set: 'setTimeout' | 'setInterval', clear: 'clearTimeout' | 'clearInterval') => {
  const seen: { unhandled: unknown[] } = { unhandled: [] };
  const onUnhandled = (e: unknown) => { seen.unhandled = [...seen.unhandled, e]; };
  const [made, cleared] = [vi.spyOn(globalThis, set), vi.spyOn(globalThis, clear)];
  const own = () => made.mock.results.filter((_, i) => made.mock.calls[i][1] === ms).map((r) => r.value as unknown);
  const wasCleared = () => own().length > 0 && own().every((t) => cleared.mock.calls.some(([c]) => c === t));
  process.on('unhandledRejection', onUnhandled);
  try {
    await abortedRun(ms, connect, wasCleared);
    return { created: own().length, cleared: wasCleared(), unhandled: seen.unhandled };
  } finally { made.mockRestore(); cleared.mockRestore(); process.off('unhandledRejection', onUnhandled); }
};

describe('keep-alive helper and POST /api/practice', () => {
  it('R343 slow success sends 200 with streaming headers, leading spaces, and parsed set', { meta: { guards: ['R343.1'] } }, async () => {
    fakeTimers();
    const started = deferred<void>();
    const gate = deferred<void>();
    const app = await setupPractice(slowProvider(gate.promise, reply, () => started.resolve()));
    const reqPromise = postPractice(app, { subject: 'math', skill: '20以内的进位加法' });
    await started.promise;
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.advanceTimersByTimeAsync(15_000);
    gate.resolve();
    const res = await reqPromise;
    expect([res.statusCode, res.headers['content-type'], res.headers['cache-control']]).toEqual([200, 'application/json; charset=utf-8', 'no-store, no-transform']);
    expect(res.body.startsWith('  {')).toBe(true);
    expect(res.json().items.map((i: { answer: string }) => i.answer)).toEqual(['10', '11', '12', '13', '14', '15']);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('R343 slow failure returns failedStatus 422 with code on POST /api/practice', { meta: { guards: ['R343.2'] } }, async () => {
    fakeTimers();
    const started = deferred<void>();
    const gate = deferred<void>();
    const app = await setupPractice(slowProvider(gate.promise, JSON.stringify({ items: [] }), () => started.resolve()));
    const reqPromise = postPractice(app, { subject: 'math', skill: 'x' });
    await started.promise;
    await vi.advanceTimersByTimeAsync(15_000);
    gate.resolve();
    const res = await reqPromise;
    expect([res.statusCode, res.body.startsWith(' {')]).toEqual([200, true]);
    expect(res.json()).toMatchObject({ failedStatus: 422, code: 'no_items' });
    expect(vi.getTimerCount()).toBe(0);
  });
  it('R343 slow provider_unavailable maps failedStatus 503 with missing', { meta: { guards: ['R343.3'] } }, async () => {
    fakeTimers();
    const started = deferred<void>();
    const gate = deferred<unknown>();
    const app = track(Fastify());
    app.post('/slow', (_req, rep) => { started.resolve(); return sendWithKeepAlive(rep, gate.promise); });
    const reqPromise = app.inject({ method: 'POST', url: '/slow' });
    await started.promise;
    await vi.advanceTimersByTimeAsync(15_000);
    gate.reject(Object.assign(new FriendlyError('provider_unavailable', 'Missing DEEPSEEK_API_KEY'), { missing: 'DEEPSEEK_API_KEY' }));
    const res = await reqPromise;
    expect([res.statusCode, res.json()]).toEqual([200, { failedStatus: 503, code: 'provider_unavailable', missing: 'DEEPSEEK_API_KEY' }]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('R343 unexpected non-Friendly error becomes failedStatus 500 without leaking message and is logged', { meta: { guards: ['R343.4'] } }, async () => {
    fakeTimers();
    const started = deferred<void>();
    const gate = deferred<unknown>();
    const { log, logged } = makeLogger();
    const app = track(Fastify({ loggerInstance: log }));
    app.post('/boom', (_req, rep) => { started.resolve(); return sendWithKeepAlive(rep, gate.promise); });
    const reqPromise = app.inject({ method: 'POST', url: '/boom' });
    await started.promise;
    await vi.advanceTimersByTimeAsync(15_000);
    gate.reject(new Error('secret-token-leak'));
    const res = await reqPromise;
    expect([res.statusCode, res.json()]).toEqual([200, { failedStatus: 500, code: 'internal_error', message: 'Internal Server Error' }]);
    expect(res.body).not.toContain('secret-token-leak');
    expect([logged.errors.length, vi.getTimerCount()]).toEqual([1, 0]);
  });
  it('R343 fast paths return exact status and body without leading whitespace and clear timers', { meta: { guards: ['R343.5'] } }, async () => {
    fakeTimers();
    const ok = await postPractice(await setupPractice(fakeProvider([reply])), { subject: 'math', skill: '加法' });
    const bad = await postPractice(await setupPractice(fakeProvider([reply])), { subject: 'math' });
    const badK = await postPractice(await setupPractice(fakeProvider([reply])), { subject: 'math', skill: 'x', knowledgeId: 999 });
    const few = await postPractice(await setupPractice(fakeProvider([JSON.stringify({ items: [] })])), { subject: 'math', skill: 'x' });
    const missing = await postPractice(await setupPractice(null), { subject: 'math', skill: 'x' });
    expect([ok.statusCode, ok.body.startsWith('{'), bad.statusCode, badK.statusCode, few.statusCode, missing.statusCode]).toEqual([200, true, 400, 400, 422, 503]);
    expect(missing.json()).toMatchObject({ code: 'provider_unavailable', missing: 'DEEPSEEK_API_KEY' });
    expect(vi.getTimerCount()).toBe(0);
  });
  it('R343 real socket receives keep-alive bytes before the work finishes', { meta: { guards: ['R343.6'] } }, async () => {
    const gate = deferred<{ ok: true }>();
    const app = track(Fastify());
    app.post('/stream', (_req, rep) => sendWithKeepAlive(rep, gate.promise, 20));
    const url = await app.listen({ port: 0, host: '127.0.0.1' });
    const res = await fetch(`${url}/stream`, { method: 'POST' });
    expect([res.status, res.headers.get('content-type'), res.headers.get('cache-control')]).toEqual([200, 'application/json; charset=utf-8', 'no-store, no-transform']);
    const reader = res.body!.getReader();
    const first = await reader.read();
    expect(first.done).toBe(false);
    expect(Buffer.from(first.value).toString('utf8')).toContain(' ');
    gate.resolve({ ok: true });
    expect(JSON.parse(Buffer.concat([Buffer.from(first.value), await readRemainder(reader)]).toString('utf8'))).toEqual({ ok: true });
  });
  it('R343 client disconnect before streaming clears the wait timer without an unhandled rejection', { meta: { guards: ['R343.7'] } }, async () => {
    const result = await disconnect(5_000, async (url, ac) => {
      const pending = fetch(url, { method: 'POST', signal: ac.signal }).catch(() => null);
      return async () => { ac.abort(); await pending; };
    }, 'setTimeout', 'clearTimeout');
    expect(result).toEqual({ created: 1, cleared: true, unhandled: [] });
  });
  it('R343 client disconnect while streaming clears the beat timer without an unhandled rejection', { meta: { guards: ['R343.10'] } }, async () => {
    const result = await disconnect(37, async (url, ac) => {
      const reader = (await fetch(url, { method: 'POST', signal: ac.signal })).body!.getReader();
      await reader.read();
      return async () => { ac.abort(); await reader.cancel().catch(() => undefined); };
    }, 'setInterval', 'clearInterval');
    expect(result).toEqual({ created: 1, cleared: true, unhandled: [] });
  });
});
