import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { makeCompatProvider } from './openai-compatible';
import { DEEPSEEK } from './deepseek';
import { QWEN } from './qwen';
import { classifyAttemptError, createAttemptTracker, safeHost, sanitizeAttempts, sanitizeHost } from './call-attempts';
import { FriendlyError } from '../call';

const okJson = JSON.stringify({
  id: 'c1', object: 'chat.completion', created: 1, model: 'qwen3.8-flash',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '{"ok":true}' } }],
  usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
});

const withServer = async (handler: RequestListener, run: (baseURL: string) => Promise<void>) => {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try { await run(baseURL); }
  finally { server.closeAllConnections(); server.close(); }
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const makeInterleavedFetch = (): typeof fetch => {
  let callN = 0;
  return async (_url, init) => {
    const prompt = JSON.parse(String(init?.body)).messages[0].content[0].text;
    callN += 1;
    if (prompt === 'A' && callN === 1) {
      await wait(30);
      return new Response('err', { status: 503, headers: { 'retry-after-ms': '5' } });
    }
    await wait(prompt === 'A' ? 10 : 20);
    return new Response(okJson, { status: 200, headers: { 'content-type': 'application/json' } });
  };
};

const abortedSignal = (reason?: unknown) => {
  const c = new AbortController();
  c.abort(reason);
  return c.signal;
};

describe('safeHost and sanitizers', () => {
  it('keeps only the lower-case hostname', { meta: { guards: ['R356.1'] } }, () => {
    expect(safeHost('https://dashscope.aliyuncs.com/compatible-mode/v1')).toBe('dashscope.aliyuncs.com');
    expect(safeHost('https://user:secret@DashScope-Intl.Aliyuncs.COM:8443/v1?api_key=sk-123#top')).toBe('dashscope-intl.aliyuncs.com');
    expect(safeHost('http://127.0.0.1:4321/v1')).toBe('127.0.0.1');
    expect(safeHost('not-a-url?secret=sk-999')).toBeUndefined();
    expect(sanitizeHost('https://dashscope.aliyuncs.com/v1')).toBeUndefined();
    expect(sanitizeHost('dashscope.aliyuncs.com?x=1')).toBeUndefined();
    expect(sanitizeHost('dashscope.aliyuncs.com')).toBe('dashscope.aliyuncs.com');
  });

  it('accepts nothing but a real hostname when reading a stored host', { meta: { guards: ['R357.7'] } }, () => {
    for (const bad of ['https:synthetic-token', 'api.example.test:8443', 'user:secret', 'a:b:c', 'a..b', '-', '[secret]', '', `${'a'.repeat(64)}.test`, `${'a'.repeat(63)}.`.repeat(4) + 'test', 'region-.example.test']) expect(sanitizeHost(bad)).toBeUndefined();
    for (const good of ['127.0.0.1', '[::1]', 'localhost', 'ws-1.ap-southeast-1.maas.aliyuncs.com']) expect(sanitizeHost(good)).toBe(good);
    expect(safeHost('https://API.Example.Test./v1')).toBe('api.example.test');
  });

  it('keeps only valid durations, HTTP statuses and fixed failure categories', { meta: { guards: ['R356.2'] } }, () => {
    expect(sanitizeAttempts([
      { ms: 123.6, outcome: 500, raw: 'sk-secret', url: 'https://x.test?k=1' },
      { ms: 40, outcome: 'timeout' }, { ms: 10, outcome: 'network' }, { ms: 5, outcome: 'aborted' },
      { ms: 10, outcome: 'raw error text with sk-secret' }, { ms: 10, outcome: 99 },
      { ms: -5, outcome: 200 }, { ms: Number.NaN, outcome: 200 },
    ])).toEqual([
      { ms: 124, outcome: 500 }, { ms: 40, outcome: 'timeout' }, { ms: 10, outcome: 'network' }, { ms: 5, outcome: 'aborted' },
    ]);
  });

  it('classifies abort, timeout and network errors without leaking error text', { meta: { guards: ['R356.3'] } }, () => {
    expect(classifyAttemptError(new Error('secret'), abortedSignal())).toBe('aborted');
    expect(classifyAttemptError(new Error('secret'), abortedSignal(new FriendlyError('timeout', 'Photo request timed out')))).toBe('timeout');
    const abortErr = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
    expect(classifyAttemptError(abortErr, undefined, abortedSignal())).toBe('timeout');
    expect(classifyAttemptError(Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_HEADERS_TIMEOUT' } }))).toBe('timeout');
    expect(classifyAttemptError(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }))).toBe('network');
  });
});

describe('makeCompatProvider attempt recording', () => {
  it('records 500 then 200 in order with host and unchanged single retry', { meta: { guards: ['R356.4', 'R356.5'] } }, async () => {
    let hit = 0;
    await withServer((_req, res) => {
      hit += 1;
      if (hit === 1) { res.writeHead(500, { 'retry-after-ms': '5' }).end('{"error":"boom"}'); return; }
      res.writeHead(200, { 'content-type': 'application/json' }).end(okJson);
    }, async (baseURL) => {
      const res = await makeCompatProvider({ ...QWEN, baseURL }, 'sk-test-secret').complete({ prompt: 'p', effort: 'off' });
      expect(hit).toBe(2);
      expect(res.host).toBe('127.0.0.1');
      expect(res.attempts?.map((a) => a.outcome)).toEqual([500, 200]);
      expect(res.attempts?.every((a) => Number.isFinite(a.ms) && a.ms >= 0)).toBe(true);
      expect(JSON.stringify({ host: res.host, attempts: res.attempts })).not.toMatch(/sk-test-secret|\/chat\/completions|boom|\?/);
    });
  });

  it('records network and timeout failures without leaking error text', { meta: { guards: ['R356.6'] } }, async () => {
    const netTracker = createAttemptTracker();
    const netFail: typeof fetch = async () => { throw new TypeError('fetch failed: Bearer sk-leak https://x.test?k=1'); };
    const netProvider = makeCompatProvider({ ...DEEPSEEK, baseURL: 'https://api.deepseek.com/v1?key=sk-leak' }, 'sk-leak', { fetch: netFail });
    await expect(netProvider.complete({ prompt: 'body-secret', effort: 'off', attemptTracker: netTracker })).rejects.toThrow();
    expect(netTracker.snapshot().host).toBe('api.deepseek.com');
    expect(netTracker.snapshot().attempts?.map((a) => a.outcome)).toEqual(['network', 'network']);
    expect(JSON.stringify(netTracker.snapshot())).not.toMatch(/sk-leak|body-secret|fetch failed|\?/);

    const timeoutTracker = createAttemptTracker();
    const timeoutFail: typeof fetch = async () => { throw Object.assign(new Error('Request timed out'), { name: 'TimeoutError' }); };
    await expect(makeCompatProvider(DEEPSEEK, 'sk-leak', { fetch: timeoutFail }).complete({ prompt: 'p', effort: 'off', attemptTracker: timeoutTracker })).rejects.toThrow();
    expect(timeoutTracker.snapshot().attempts?.map((a) => a.outcome)).toEqual(['timeout', 'timeout']);
  });

  it('records non-retryable 400 once', { meta: { guards: ['R356.7'] } }, async () => {
    const badReq: typeof fetch = async () => new Response('invalid sk-leak', { status: 400 });
    const badTracker = createAttemptTracker();
    await expect(makeCompatProvider(DEEPSEEK, 'sk-leak', { fetch: badReq }).complete({ prompt: 'p', effort: 'off', attemptTracker: badTracker })).rejects.toThrow(/400/);
    expect(badTracker.snapshot().attempts?.map((a) => a.outcome)).toEqual([400]);
  });

  it('records caller abort as aborted and deadline abort as timeout', { meta: { guards: ['R356.8'] } }, async () => {
    const hangFetch: typeof fetch = (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
    });
    const provider = makeCompatProvider(QWEN, 'sk-leak', { fetch: hangFetch });
    const cancel = new AbortController();
    const cancelTracker = createAttemptTracker();
    setTimeout(() => cancel.abort(), 15);
    await expect(provider.complete({ prompt: 'p', effort: 'off', maxRetries: 0, signal: cancel.signal, attemptTracker: cancelTracker })).rejects.toThrow(/aborted/i);
    expect(cancelTracker.snapshot().attempts?.map((a) => a.outcome)).toEqual(['aborted']);

    const deadline = new AbortController();
    const deadlineTracker = createAttemptTracker();
    setTimeout(() => deadline.abort(new FriendlyError('timeout', 'Photo request timed out')), 15);
    await expect(provider.complete({ prompt: 'p', effort: 'off', maxRetries: 0, signal: deadline.signal, attemptTracker: deadlineTracker })).rejects.toThrow(/aborted/i);
    expect(deadlineTracker.snapshot().attempts?.map((a) => a.outcome)).toEqual(['timeout']);
  });

  it('keeps concurrent calls completely isolated on one provider instance', { meta: { guards: ['R356.9'] } }, async () => {
    const provider = makeCompatProvider(QWEN, 'sk-test', { fetch: makeInterleavedFetch() });
    const [a, b] = await Promise.all([
      provider.complete({ prompt: 'A', effort: 'off' }),
      provider.complete({ prompt: 'B', effort: 'off' }),
    ]);
    expect(a.attempts?.map((x) => x.outcome)).toEqual([503, 200]);
    expect(b.attempts?.map((x) => x.outcome)).toEqual([200]);
    expect([a.host, b.host]).toEqual(['dashscope.aliyuncs.com', 'dashscope.aliyuncs.com']);
  });
});
