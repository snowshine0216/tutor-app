import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDb } from '../store/db';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { recordUsage } from '../usage/ledger';
import { clearTraceText, getTrace } from '../trace/repo';
import { callCompletion, FriendlyError } from './call';
import { callPhoto } from './photo-call';
import { makeCompatProvider } from './providers/openai-compatible';
import { QWEN } from './providers/qwen';

const okJson = JSON.stringify({
  id: 'c1', object: 'chat.completion', created: 1, model: 'qwen3.8-flash',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '{"items":[{"question":"1 + 1 ="}]}' } }],
  usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
});

const retryThenOk = (): typeof fetch => {
  let n = 0;
  return async () => {
    n += 1;
    if (n === 1) return new Response('err', { status: 502, headers: { 'retry-after-ms': '1' } });
    return new Response(okJson, { status: 200, headers: { 'content-type': 'application/json' } });
  };
};

const readStored = (db: ReturnType<typeof openDb>) => {
  const rows = db.prepare('SELECT id, ok, meta FROM usage').all() as Array<{ id: number; ok: number; meta: string }>;
  return { rows, meta: JSON.parse(rows[0].meta) as { host?: string; attempts?: Array<{ ms: number; outcome: unknown }> } };
};

const fetchTraceDetail = async (db: ReturnType<typeof openDb>, provider: ReturnType<typeof makeCompatProvider>, id: number) => {
  const app = await buildServer({
    config: testConfig({}), db,
    brainFor: () => ({ provider, effort: 'low' }),
    pickBrain: (c) => ({ provider, effort: c.effort }),
  });
  try { return (await app.inject({ url: `/api/trace/${id}` })).json(); }
  finally { await app.close(); }
};

afterEach(() => vi.useRealTimers());

describe('usage meta storage and trace API for call attempts', () => {
  it('stores one row with host and attempts in meta JSON on success and failure, and clears on DELETE', { meta: { guards: ['R356.10'] } }, async () => {
    const db = openDb(':memory:');
    const provider = makeCompatProvider(QWEN, 'sk-secret', { fetch: retryThenOk() });
    await callCompletion(
      { provider, effort: 'low', record: (r) => recordUsage(db, r), now: () => new Date(1000) },
      { prompt: 'grade please' }, { purpose: 'grade', ref: 'w1' }, (r) => ({ value: r.text }),
    );
    const { rows, meta } = readStored(db);
    expect([rows.length, meta.host, meta.attempts?.map((a) => a.outcome)]).toEqual([1, 'dashscope.aliyuncs.com', [502, 200]]);
    const detail = await fetchTraceDetail(db, provider, rows[0].id);
    expect([detail.host, detail.attempts.map((a: { outcome: unknown }) => a.outcome)]).toEqual(['dashscope.aliyuncs.com', [502, 200]]);
    expect(clearTraceText(db)).toBe(1);
    const cleared = getTrace(db, rows[0].id);
    expect([cleared?.host, cleared?.attempts]).toEqual([undefined, undefined]);
  });

  it('records the in-flight attempt as timeout when the photo deadline wins Promise.race', { meta: { guards: ['R356.11'] } }, async () => {
    vi.useFakeTimers();
    const db = openDb(':memory:');
    const provider = makeCompatProvider(QWEN, 'sk-secret', { fetch: () => new Promise<Response>(() => {}) });
    const work = callPhoto(
      { provider, effort: 'low', record: (r) => recordUsage(db, r), now: () => new Date(1000) },
      { prompt: 'read', images: [{ mime: 'image/png', base64: 'AAA' }] }, { purpose: 'read', ref: 'l1' },
      () => ({ error: new FriendlyError('bad_reply', 'bad') }),
    );
    const outcome = work.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(150_000);
    expect(await outcome).toMatchObject({ code: 'timeout' });
    const { rows, meta } = readStored(db);
    expect([rows.length, rows[0].ok, meta.host, meta.attempts?.[0].outcome]).toEqual([1, 0, 'dashscope.aliyuncs.com', 'timeout']);
    expect(meta.attempts?.[0].ms).toBeGreaterThanOrEqual(0);
  });

  it('drops unsafe host or attempt fields when reading legacy or corrupted rows', { meta: { guards: ['R356.12'] } }, () => {
    const db = openDb(':memory:');
    recordUsage(db, {
      ts: 1, kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash', purpose: 'grade',
      cost: 0, currency: 'CNY', ok: true,
      meta: { prompt: 'P', reply: 'R', host: 'https://sk-secret@bad.test/v1', attempts: [{ ms: 50, outcome: 'raw error sk-secret' }, { ms: 20, outcome: 200 }] },
    });
    const row = db.prepare('SELECT id FROM usage').get() as { id: number };
    const t = getTrace(db, row.id);
    expect(t?.host).toBeUndefined();
    expect(t?.attempts).toEqual([{ ms: 20, outcome: 200 }]);
  });
});
