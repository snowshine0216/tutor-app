import { describe, it, expect, afterEach } from 'vitest';
import { openDb } from '../store/db';
import { recordUsage, type UsageRow } from '../usage/ledger';
import { startFakePhoenix, type FakePhoenix } from './fake-server';
import { startTracingLoop } from './loop';
import { clearTraceAndMark, getTraceExport } from './state';
import { traceIds } from './span';
import { testConfig } from '../test-config';

const servers: FakePhoenix[] = [];
afterEach(async () => { await Promise.all(servers.splice(0).map((s) => s.close())); });

const row = (over: Partial<UsageRow> = {}): UsageRow => ({
  ts: Date.parse('2026-12-25T01:00:00.000Z'), kind: 'brain', provider: 'deepseek', model: 'deepseek-flash',
  purpose: 'grade', inputTokens: 10, outputTokens: 5, cost: 0.001, currency: 'USD', ok: true,
  meta: { prompt: 'P', reply: 'R' }, ...over,
});

const makeScheduler = () => {
  const scheduled: Array<{ fn: () => void; ms: number }> = [];
  return {
    lastDelay: () => scheduled.at(-1)?.ms ?? 0,
    schedule: (fn: () => void, ms: number) => { scheduled.push({ fn, ms }); return { unref: () => undefined }; },
    cancel: () => undefined,
  };
};

const setup = async () => {
  const fx = await startFakePhoenix({ apiKey: 'fake-px-3', project: 'tutor-dev' });
  servers.push(fx);
  const db = openDb(':memory:');
  const config = testConfig({ PHOENIX_URL: fx.url, PHOENIX_API_KEY: 'fake-px-3', PHOENIX_PROJECT: 'tutor-dev' });
  let nowMs = Date.parse('2026-12-25T01:00:00.000Z');
  const sched = makeScheduler();
  const loop = startTracingLoop({
    db, config, tracing: config.tracing!, now: () => nowMs, schedule: sched.schedule, cancel: sched.cancel,
    timeoutMs: 1_000, clearRecheckMs: 5_000,
  });
  return { fx, db, loop, setNow: (ms: number) => { nowMs = ms; }, getNow: () => nowMs };
};

const spanIdOf = (db: ReturnType<typeof openDb>, id: number) => traceIds(getTraceExport(db)!.dbId, id).spanId;

const runAt = async (h: Awaited<ReturnType<typeof setup>>, deltaMs: number) => {
  h.setNow(h.getNow() + deltaMs);
  await h.loop.runOnce();
};

describe('tracing loop clear and poison-row isolation', () => {
  it('CLEAR: waits for two empty checks 5s apart, keeps mark on outage, finishes in-flight batch', async () => {
    const h = await setup();
    recordUsage(h.db, row({ purpose: 'before-clear' }));
    h.fx.onNextPost(() => { clearTraceAndMark(h.db, h.getNow() + 100); });
    await h.loop.runOnce();
    expect([h.loop.status().clearing, getTraceExport(h.db)?.lastId]).toEqual([true, 1]);
    h.fx.setMode('error', 502);
    await h.loop.runOnce();
    expect(h.loop.status().clearing).toBe(true);
    h.fx.setMode('normal');
    await h.loop.runOnce();
    expect([h.loop.status().clearing, h.fx.storedSpans()]).toEqual([true, []]);
    await runAt(h, 4_999);
    expect(h.loop.status().clearing).toBe(true);
    await runAt(h, 1);
    expect([h.loop.status().clearing, getTraceExport(h.db)?.clearAt]).toEqual([false, null]);
    h.loop.stop();
  });

  it('CLEAR: a span that appears between the two empty checks is deleted and clearing stays true until a new double check passes', async () => {
    const h = await setup();
    const clearAt = h.getNow();
    clearTraceAndMark(h.db, clearAt);
    await h.loop.runOnce();
    expect(h.loop.status().clearing).toBe(true);
    h.fx.seed({
      name: 'late', context: { trace_id: 'a'.repeat(32), span_id: 'b'.repeat(16) }, span_kind: 'LLM',
      start_time: new Date(clearAt).toISOString(), end_time: new Date(clearAt).toISOString(), status_code: 'OK', status_message: '',
      attributes: { 'input.value': '', 'output.value': '', 'llm.model_name': 'm', 'llm.provider': 'p', 'llm.token_count.prompt': 0, 'llm.token_count.completion': 0, 'llm.token_count.total': 0, metadata: { usageId: 9, cost: 0, currency: 'USD', code: 'dev' } },
    });
    await runAt(h, 5_000);
    expect([h.fx.storedSpans(), h.loop.status().clearing]).toEqual([[], true]);
    await runAt(h, 4_999);
    expect(h.loop.status().clearing).toBe(true);
    await runAt(h, 1);
    expect([h.loop.status().clearing, getTraceExport(h.db)?.clearAt]).toEqual([false, null]);
    h.loop.stop();
  });

  it('CLEAR: a second clear keeps the later time and resets the double-check', async () => {
    const h = await setup();
    recordUsage(h.db, row({ ts: h.getNow() }));
    await h.loop.runOnce();
    clearTraceAndMark(h.db, h.getNow());
    await h.loop.runOnce();
    const later = h.getNow() + 10_000;
    clearTraceAndMark(h.db, later);
    expect(getTraceExport(h.db)?.clearAt).toBe(later);
    h.setNow(h.getNow() + 6_000);
    await h.loop.runOnce();
    expect(h.loop.status().clearing).toBe(true);
    h.setNow(h.getNow() + 5_000);
    await h.loop.runOnce();
    expect(h.loop.status().clearing).toBe(false);
    h.loop.stop();
  });

  it('ROWS: isolates and skips a row that causes unrecognised 400 or 422 while sending good siblings once', async () => {
    const h = await setup();
    ['before', 'bad', 'beside', 'after'].forEach((purpose) => recordUsage(h.db, row({ purpose })));
    h.fx.markRawReject(spanIdOf(h.db, 2), 422);
    await h.loop.runOnce();
    expect(h.fx.storedSpans().map((s) => s.name)).toEqual(['before', 'beside', 'after']);
    expect(h.loop.status()).toMatchObject({ waiting: 0, skipped: 1, lastError: null });
    h.loop.stop();
  });

  it('ROWS: isolates an accepted-but-never-stored row after 3 ticks, keeps first miss silent, reports not_stored from second', async () => {
    const h = await setup();
    ['before', 'ghost', 'beside', 'after'].forEach((purpose) => recordUsage(h.db, row({ purpose })));
    h.fx.markUnstoreable(spanIdOf(h.db, 2));
    await h.loop.runOnce();
    expect(h.loop.status()).toMatchObject({ skipped: 0, lastError: null });
    for (let i = 0; i < 2; i += 1) {
      await h.loop.runOnce();
      expect(h.loop.status()).toMatchObject({ skipped: 0, lastError: 'not_stored' });
    }
    for (let i = 0; i < 4; i += 1) await h.loop.runOnce();
    expect(h.fx.storedSpans().map((s) => s.name)).toEqual(['before', 'beside', 'after']);
    expect(h.loop.status()).toMatchObject({ waiting: 0, skipped: 1, lastError: null });
    h.loop.stop();
  });

  it('DOWN: an outage (404/408/429/503) during single-row mode never skips a row', async () => {
    const h = await setup();
    ['one', 'two', 'three'].forEach((purpose) => recordUsage(h.db, row({ purpose })));
    h.fx.markUnstoreable(spanIdOf(h.db, 2));
    for (let i = 0; i < 3; i += 1) await h.loop.runOnce();
    await h.loop.runOnce(); // advances past 'one', enters 'two'
    for (const code of [404, 408, 429, 503]) {
      h.fx.setMode('error', code);
      await h.loop.runOnce();
      expect(h.loop.status()).toMatchObject({ skipped: 0, lastError: `http_${code}` });
    }
    expect(getTraceExport(h.db)?.lastId).toBe(1);
    h.loop.stop();
  });
});
