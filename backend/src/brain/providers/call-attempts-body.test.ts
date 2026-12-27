import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { openDb } from '../../store/db';
import { recordUsage } from '../../usage/ledger';
import { callCompletion, FriendlyError } from '../call';
import { makeCompatProvider } from './openai-compatible';
import { QWEN } from './qwen';
import { createAttemptTracker, sanitizeAttempts, wrapFetchWithAttempts } from './call-attempts';

const okJson = JSON.stringify({
  id: 'c1', object: 'chat.completion', created: 1, model: 'qwen3.8-flash',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '{"items":[{"question":"1 + 1 ="}]}' } }],
  usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
});

const withServer = async (handler: RequestListener, run: (baseURL: string) => Promise<void>) => {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try { await run(baseURL); }
  finally { server.closeAllConnections(); server.close(); }
};

const deadlineEnd = (ms: number) => {
  const controller = new AbortController();
  const { promise, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    const error = new FriendlyError('timeout', 'Photo request timed out');
    controller.abort(error);
    reject(error);
  }, ms);
  return { signal: controller.signal, end: promise, clear: () => clearTimeout(timer) };
};

describe('call attempts body lifecycle', () => {
  it('waits for a slow body after early 200 headers and records headersMs below ms', { meta: { guards: ['R357.1'] } }, async () => {
    await withServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.flushHeaders();
      res.write(okJson.slice(0, 20));
      setTimeout(() => res.end(okJson.slice(20)), 80);
    }, async (baseURL) => {
      const res = await makeCompatProvider({ ...QWEN, baseURL }, 'sk-test').complete({ prompt: 'p', effort: 'off', maxRetries: 0 });
      const [attempt] = res.attempts ?? [];
      expect(attempt?.outcome).toBe(200);
      expect(attempt?.ms).toBeGreaterThanOrEqual(70);
      expect((attempt as { headersMs?: number }).headersMs).toBeGreaterThanOrEqual(0);
      expect((attempt as { headersMs?: number }).headersMs).toBeLessThan(attempt!.ms - 30);
    });
  });

  it('records a 200 body dropped halfway as network instead of success', { meta: { guards: ['R357.2'] } }, async () => {
    await withServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': String(okJson.length + 200) });
      res.write(okJson.slice(0, 30));
      setTimeout(() => res.socket?.destroy(), 40);
    }, async (baseURL) => {
      const tracker = createAttemptTracker();
      const provider = makeCompatProvider({ ...QWEN, baseURL }, 'sk-test');
      await expect(provider.complete({ prompt: 'p', effort: 'off', maxRetries: 0, attemptTracker: tracker })).rejects.toThrow();
      const [attempt] = tracker.snapshot().attempts ?? [];
      expect(attempt?.outcome).toBe('network');
      expect((attempt as { headersMs?: number }).headersMs).toBeGreaterThanOrEqual(0);
      expect(attempt?.ms).toBeGreaterThanOrEqual(30);
    });
  });

  it('records a deadline during a stalled 200 body as timeout', { meta: { guards: ['R357.3'] } }, async () => {
    await withServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': '9999' });
      res.write('{"partial":');
    }, async (baseURL) => {
      const db = openDb(':memory:');
      const d = deadlineEnd(60);
      const deps = { provider: makeCompatProvider({ ...QWEN, baseURL }, 'sk-test'), effort: 'off' as const, record: (r: Parameters<typeof recordUsage>[1]) => recordUsage(db, r), now: () => new Date(1000) };
      try {
        await expect(callCompletion(deps, { prompt: 'p', signal: d.signal, maxRetries: 0 }, { purpose: 'read', ref: 'l1' }, (r) => ({ value: r.text }), d.end)).rejects.toMatchObject({ code: 'timeout' });
      } finally { d.clear(); }
      const row = db.prepare('SELECT ok, meta FROM usage').get() as { ok: number; meta: string };
      const [attempt] = (JSON.parse(row.meta) as { attempts: Array<{ ms: number; headersMs?: number; outcome: unknown }> }).attempts;
      expect([row.ok, attempt.outcome]).toEqual([0, 'timeout']);
      expect(attempt.headersMs).toBeGreaterThanOrEqual(0);
      expect(attempt.ms).toBeGreaterThanOrEqual(40);
    });
  });

  it('preserves status, headers, url, body and json() and settles 500 retry then 200', { meta: { guards: ['R357.4'] } }, async () => {
    let hit = 0;
    await withServer((_req, res) => {
      hit += 1;
      if (hit === 1) { res.writeHead(500, { 'retry-after-ms': '5', 'content-type': 'text/plain' }).end('boom'); return; }
      res.writeHead(200, { 'content-type': 'application/json', 'x-test': 'yes' }).end(okJson);
    }, async (baseURL) => {
      const tracker = createAttemptTracker();
      const wrapped = wrapFetchWithAttempts(globalThis.fetch, tracker);
      const r1 = await wrapped(`${baseURL}/chat/completions`, { method: 'POST', body: '{}' });
      await r1.body?.cancel();
      const r2 = await wrapped(`${baseURL}/chat/completions`, { method: 'POST', body: '{}' });
      expect([r2.status, r2.headers.get('x-test'), r2.url]).toEqual([200, 'yes', `${baseURL}/chat/completions`]);
      expect(await r2.json()).toEqual(JSON.parse(okJson));
      const attempts = tracker.snapshot().attempts ?? [];
      expect(attempts.map((a) => a.outcome)).toEqual([500, 200]);
      expect(attempts.every((a) => typeof (a as { headersMs?: number }).headersMs === 'number')).toBe(true);
    });
  });

  it('settles a 500 followed by 200 through the SDK with headersMs on both attempts', { meta: { guards: ['R357.6'] } }, async () => {
    let hit = 0;
    await withServer((_req, res) => {
      hit += 1;
      if (hit === 1) { res.writeHead(500, { 'retry-after-ms': '5' }).end('boom'); return; }
      res.writeHead(200, { 'content-type': 'application/json' }).end(okJson);
    }, async (baseURL) => {
      const res = await makeCompatProvider({ ...QWEN, baseURL }, 'sk-test').complete({ prompt: 'p', effort: 'off' });
      const attempts = res.attempts ?? [];
      expect(attempts.map((a) => a.outcome)).toEqual([500, 200]);
      expect(attempts.every((a) => typeof (a as { headersMs?: number }).headersMs === 'number')).toBe(true);
    });
  });

  it('sanitizes optional headersMs and keeps rows without headersMs valid', { meta: { guards: ['R357.5'] } }, () => {
    expect(sanitizeAttempts([
      { ms: 120, headersMs: 19.6, outcome: 200 },
      { ms: 80, headersMs: -1, outcome: 500 },
      { ms: 60, headersMs: Number.NaN, outcome: 'timeout' },
      { ms: 40, outcome: 200 },
    ])).toEqual([
      { ms: 120, headersMs: 20, outcome: 200 },
      { ms: 80, outcome: 500 },
      { ms: 60, outcome: 'timeout' },
      { ms: 40, outcome: 200 },
    ]);
  });
});
