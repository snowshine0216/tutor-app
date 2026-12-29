import { describe, it, expect, afterEach } from 'vitest';
import { startFakePhoenix, type FakePhoenix } from './fake-server';
import { createPhoenixClient } from './client';
import type { PhoenixSpan } from './span';

const span = (id: string, endIso = '2026-12-25T01:00:00.000Z'): PhoenixSpan => ({
  name: 'grade',
  context: { trace_id: id.padStart(32, '0'), span_id: id.padStart(16, '0') },
  span_kind: 'LLM',
  start_time: endIso,
  end_time: endIso,
  status_code: 'OK',
  status_message: '',
  attributes: {
    'input.value': 'in',
    'output.value': 'out',
    'llm.model_name': 'm',
    'llm.provider': 'p',
    'llm.token_count.prompt': 1,
    'llm.token_count.completion': 1,
    'llm.token_count.total': 2,
    metadata: { usageId: 1, cost: 0, currency: 'USD', code: 'dev' },
  },
});

const servers: FakePhoenix[] = [];
afterEach(async () => { await Promise.all(servers.splice(0).map((s) => s.close())); });

const boot = async (apiKey = 'fake-px-1') => {
  const fx = await startFakePhoenix({ apiKey, project: 'tutor-dev' });
  servers.push(fx);
  return fx;
};

describe('phoenix HTTP client', () => {
  it('posts spans with Bearer auth, handles 202 and delayed visibility on GET', async () => {
    const fx = await boot();
    fx.setVisibilityDelay(1);
    const client = createPhoenixClient({ url: fx.url, apiKey: 'fake-px-1', project: 'tutor-dev' });
    const s = span('1a');
    expect(await client.postSpans([s])).toEqual({ kind: 'accepted' });
    expect(fx.lastAuth()).toBe('Bearer fake-px-1');
    expect(await client.fetchSpanIds([s.context.span_id])).toEqual({ kind: 'ok', ids: [] });
    fx.flushPending();
    expect(await client.fetchSpanIds([s.context.span_id])).toEqual({ kind: 'ok', ids: [s.context.span_id] });
  });

  it('parses unwrapped text/plain 400 holding duplicate_spans and invalid_spans', async () => {
    const fx = await boot();
    const [s1, s2, s3] = [span('11'), span('22'), span('33')];
    fx.seed(s1);
    fx.markInvalid(s2.context.span_id);
    const client = createPhoenixClient({ url: fx.url, apiKey: 'fake-px-1', project: 'tutor-dev' });
    expect(await client.postSpans([s1, s2, s3])).toEqual({
      kind: 'rejected', duplicateIds: [s1.context.span_id], invalidIds: [s2.context.span_id],
    });
  });

  it('parses wrapped detail JSON string holding duplicate_spans and invalid_spans', async () => {
    const [s1, s2] = [span('11'), span('22')];
    const detail = JSON.stringify({ duplicate_spans: [s1.context.span_id], invalid_spans: [s2.context.span_id] });
    const fetcher: typeof fetch = async () => new Response(JSON.stringify({ detail }), { status: 400 });
    const client = createPhoenixClient({ url: 'http://127.0.0.1:6006', apiKey: 'fake-px-1', project: 'tutor-dev', fetcher });
    expect(await client.postSpans([s1, s2])).toEqual({
      kind: 'rejected', duplicateIds: [s1.context.span_id], invalidIds: [s2.context.span_id],
    });
  });

  it('treats FastAPI 422 detail arrays as bad_payload without skipping known duplicate spans', async () => {
    const fx = await boot();
    const s = span('44');
    fx.markRawReject(s.context.span_id, 422);
    const client = createPhoenixClient({ url: fx.url, apiKey: 'fake-px-1', project: 'tutor-dev' });
    expect(await client.postSpans([s])).toEqual({ kind: 'bad_payload', code: 'http_422' });
  });

  it('maps 401, 5xx and hanging sockets to short error codes without leaking secrets', async () => {
    const fx = await boot('fake-px-2');
    const badAuth = createPhoenixClient({ url: fx.url, apiKey: 'fake-wrong', project: 'tutor-dev' });
    expect(await badAuth.postSpans([span('aa')])).toEqual({ kind: 'error', code: 'http_401' });

    fx.setMode('error', 503);
    const client = createPhoenixClient({ url: fx.url, apiKey: 'fake-px-2', project: 'tutor-dev' });
    expect(await client.postSpans([span('bb')])).toEqual({ kind: 'error', code: 'http_503' });

    const impatient = createPhoenixClient({ url: fx.url, apiKey: 'fake-px-2', project: 'tutor-dev', timeoutMs: 30 });
    fx.setMode('hang');
    expect(await impatient.postSpans([span('cc')])).toEqual({ kind: 'error', code: 'timeout' });
  });

  it('deletes traces in a time window and treats 404 project as empty', async () => {
    const fx = await boot();
    const oldSpan = span('01', '2026-12-25T01:00:00.000Z');
    const newSpan = span('02', '2026-12-25T03:00:00.000Z');
    fx.seed(oldSpan);
    fx.seed(newSpan);
    const client = createPhoenixClient({ url: fx.url, apiKey: 'fake-px-1', project: 'tutor-dev' });
    const cut = Date.parse('2026-12-25T02:00:00.000Z');
    expect(await client.checkEmpty(cut)).toEqual({ kind: 'ok', empty: false });
    expect(await client.deleteTraces(cut)).toEqual({ kind: 'ok' });
    expect(await client.checkEmpty(cut)).toEqual({ kind: 'ok', empty: true });
    expect(fx.storedIds()).toEqual([newSpan.context.span_id]);

    const missing = createPhoenixClient({ url: fx.url, apiKey: 'fake-px-1', project: 'missing-proj' });
    expect(await missing.deleteTraces(cut)).toEqual({ kind: 'ok' });
    expect(await missing.checkEmpty(cut)).toEqual({ kind: 'ok', empty: true });
  });
});
