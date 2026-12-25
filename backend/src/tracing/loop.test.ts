import { describe, it, expect, afterEach } from 'vitest';
import { openDb } from '../store/db';
import { recordUsage, type UsageRow } from '../usage/ledger';
import { startFakePhoenix, type FakePhoenix } from './fake-server';
import { startTracingLoop } from './loop';
import { clearTraceAndMark, getTraceExport, initTraceExport } from './state';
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

const makeLoop = (db: ReturnType<typeof openDb>, fx: FakePhoenix, env: Record<string, string> = {}) => {
  const config = testConfig({ PHOENIX_URL: fx.url, PHOENIX_API_KEY: 'fake-px-3', PHOENIX_PROJECT: 'tutor-dev', ...env });
  const warnings: Array<{ fields: Record<string, unknown>; msg: string }> = [];
  const sched = makeScheduler();
  const loop = startTracingLoop({
    db, config, tracing: config.tracing!, schedule: sched.schedule, cancel: sched.cancel, timeoutMs: 1_000,
    logWarn: (fields, msg) => warnings.push({ fields, msg }),
  });
  return { config, warnings, sched, loop };
};

const setup = async (env: Record<string, string> = {}) => {
  const fx = await startFakePhoenix({ apiKey: 'fake-px-3', project: 'tutor-dev' });
  servers.push(fx);
  const db = openDb(':memory:');
  return { fx, db, ...makeLoop(db, fx, env) };
};

const dupSpan = (dbId: string, id: number) => ({
  name: 'dup', context: { trace_id: traceIds(dbId, id).traceId, span_id: traceIds(dbId, id).spanId },
  span_kind: 'LLM' as const, start_time: '2026-12-25T01:00:00.000Z', end_time: '2026-12-25T01:00:00.000Z',
  status_code: 'OK' as const, status_message: '',
  attributes: {
    'input.value': '', 'output.value': '', 'llm.model_name': 'm', 'llm.provider': 'p',
    'llm.token_count.prompt': 0, 'llm.token_count.completion': 0, 'llm.token_count.total': 0,
    metadata: { usageId: id, cost: 0, currency: 'USD', code: 'dev' },
  },
});

const runRestartCheck = async (db: ReturnType<typeof openDb>, fx: FakePhoenix) => {
  fx.setVisibilityDelay(0);
  recordUsage(db, row({ purpose: 'practice' }));
  const run2 = makeLoop(db, fx);
  await run2.loop.runOnce();
  expect(fx.storedSpans().map((s) => s.name)).toEqual(['grade', 'explain', 'practice']);
  run2.loop.stop();
};

const checkBackoffCap = async (h: Awaited<ReturnType<typeof setup>>) => {
  const d1 = h.sched.lastDelay();
  await h.loop.runOnce();
  expect(h.sched.lastDelay()).toBeGreaterThan(d1);
  expect(h.warnings).toHaveLength(1);
  expect(h.loop.status()).toMatchObject({ waiting: 1, lastError: 'http_503' });
  for (let i = 0; i < 8; i += 1) await h.loop.runOnce();
  expect([h.sched.lastDelay(), h.warnings.length]).toEqual([5 * 60_000, 1]);
};

describe('tracing loop', () => {
  it('ROWS: skips pre-existing rows, waits on delayed 202, sends failures, survives restart', async () => {
    const h = await setup();
    h.loop.stop();
    const db = openDb(':memory:');
    recordUsage(db, row({ purpose: 'old-row' }));
    const run1 = makeLoop(db, h.fx);
    recordUsage(db, row({ purpose: 'grade' }));
    recordUsage(db, row({ purpose: 'explain', ok: false, error: 'bad json' }));
    h.fx.setVisibilityDelay(1);
    await run1.loop.runOnce();
    expect([getTraceExport(db)?.lastId, run1.loop.status().lastError, run1.warnings.length]).toEqual([1, null, 0]);
    h.fx.flushPending();
    await run1.loop.runOnce();
    expect(h.fx.storedSpans().map((s) => s.name)).toEqual(['grade', 'explain']);
    expect(h.fx.storedSpans()[1]).toMatchObject({ status_code: 'ERROR', status_message: 'bad json' });
    run1.loop.stop();
    await runRestartCheck(db, h.fx);
  });

  it('ROWS: batches at most 50 rows in id order', async () => {
    const h = await setup();
    for (let i = 0; i < 55; i += 1) recordUsage(h.db, row({ purpose: `call-${i}` }));
    await h.loop.runOnce();
    expect([h.fx.storedSpans().length, h.loop.status().waiting]).toEqual([50, 5]);
    await h.loop.runOnce();
    expect([h.fx.storedSpans().length, h.loop.status().waiting]).toEqual([55, 0]);
    h.loop.stop();
  });

  it('ROWS: handles 400 duplicate_spans and invalid_spans while still sending all valid rows', async () => {
    const h = await setup();
    ['dup', 'bad', 'ok'].forEach((purpose) => recordUsage(h.db, row({ purpose })));
    const dbId = getTraceExport(h.db)!.dbId;
    h.fx.seed(dupSpan(dbId, 1));
    h.fx.markInvalid(traceIds(dbId, 2).spanId);
    await h.loop.runOnce();
    expect(h.fx.storedSpans().map((s) => s.name)).toEqual(['dup', 'ok']);
    expect(h.loop.status()).toMatchObject({ waiting: 0, skipped: 1, lastError: null });
    h.loop.stop();
  });

  it('ROWS: a resent batch that was already stored ends with skipped 0', async () => {
    const h = await setup();
    ['first', 'second'].forEach((purpose) => recordUsage(h.db, row({ purpose })));
    const dbId = getTraceExport(h.db)!.dbId;
    h.fx.seed(dupSpan(dbId, 1));
    h.fx.seed(dupSpan(dbId, 2));
    await h.loop.runOnce();
    expect(h.loop.status()).toMatchObject({ waiting: 0, skipped: 0, lastError: null });
    expect(getTraceExport(h.db)?.lastId).toBe(2);
    h.loop.stop();
  });

  it('DOWN: backs off up to 5 minutes on 5xx/hang, logs one warning per state change, then recovers', async () => {
    const h = await setup();
    recordUsage(h.db, row({ purpose: 'after-outage' }));
    h.fx.setMode('error', 503);
    await h.loop.runOnce();
    await checkBackoffCap(h);
    h.fx.setMode('hang');
    await h.loop.runOnce();
    expect([h.loop.status().lastError, h.warnings.length]).toEqual(['timeout', 2]);
    h.fx.setMode('normal');
    await h.loop.runOnce();
    expect(h.fx.storedSpans().map((s) => s.name)).toEqual(['after-outage']);
    expect(h.loop.status()).toMatchObject({ waiting: 0, lastError: null });
    expect(JSON.stringify(h.warnings)).not.toContain('fake-px-3');
    h.loop.stop();
  });

  it('SECRET: planted fake keys appear in no request body, log or stored Phoenix span', async () => {
    const keys = ['ds-planted-secret-11', 'qw-planted-secret-22', 'db-planted-secret-33'];
    const h = await setup({ DEEPSEEK_API_KEY: keys[0], DASHSCOPE_API_KEY: keys[1], DOUBAO_API_KEY: keys[2] });
    recordUsage(h.db, row({ meta: { prompt: `${keys[0]} ${keys[1]}`, reply: `${keys[2]} fake-px-3` }, ok: false, error: `err ${keys[0]}` }));
    await h.loop.runOnce();
    const dumped = JSON.stringify(h.fx.storedSpans()) + JSON.stringify(h.fx.rawBodies()) + JSON.stringify(h.warnings);
    [...keys, 'fake-px-3'].forEach((s) => expect(dumped).not.toContain(s));
    expect(dumped).toContain('[redacted]');
    h.loop.stop();
  });

  it('OFF: never initializes trace_export when tracing was never turned on', () => {
    const db = openDb(':memory:');
    expect(getTraceExport(db)).toBeNull();
    clearTraceAndMark(db, 1000);
    expect(getTraceExport(db)).toBeNull();
    initTraceExport(db);
    expect(getTraceExport(db)?.dbId).toMatch(/^[a-f0-9]{32}$/);
  });
});
