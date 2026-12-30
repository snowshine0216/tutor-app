import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it, expect } from 'vitest';
import { buildBody, extractUsage, makeCompatProvider, requestOptions } from './openai-compatible';
import { DEEPSEEK } from './deepseek';
import { QWEN } from './qwen';

const req = { prompt: 'Return JSON', images: [{ mime: 'image/jpeg', base64: 'AAA' }], effort: 'low' as const };

describe('buildBody', () => {
  it('DeepSeek: image as a data URL, JSON mode, thinking params from the effort table', () => {
    expect(buildBody(DEEPSEEK, req)).toEqual({
      model: 'deepseek-flash',
      messages: [{ role: 'user', content: [
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAA' } },
        { type: 'text', text: 'Return JSON' },
      ] }],
      response_format: { type: 'json_object' },
      max_tokens: 16384,
      thinking: { type: 'enabled' }, reasoning_effort: 'low',
    });
  });
  it('Qwen: thinking explicitly off (qwen3.8-flash thinks by default)', () => {
    const body = buildBody(QWEN, { prompt: 'json please', effort: 'off' });
    expect(body).toMatchObject({ model: 'qwen3.8-flash', enable_thinking: false, messages: [{ role: 'user', content: [{ type: 'text', text: 'json please' }] }] });
  });
  it('raises max_tokens when thinking so the answer is not cut off', () => {
    expect(buildBody(QWEN, { prompt: 'json', effort: 'high' }).max_tokens).toBe(16384 + 8192);
  });
  it('uses answerTokens plus the thinking budget only when a request asks for it', { meta: { guards: ['R407.2'] } }, () => {
    expect(buildBody(QWEN, { prompt: 'read', effort: 'low', answerTokens: 16384 }).max_tokens).toBe(16384 + 1024);
    expect(buildBody(DEEPSEEK, { prompt: 'read', effort: 'low', answerTokens: 16384 }).max_tokens).toBe(16384 + 8192);
    expect(buildBody(QWEN, { prompt: 'read', effort: 'off', answerTokens: 16384 }).max_tokens).toBe(16384);
    expect(buildBody(QWEN, { prompt: 'read', effort: 'low', answerTokens: 16384, maxTokens: 500 }).max_tokens).toBe(500);
  });
  it('keeps grade, follow-up, and practice bodies unchanged when answerTokens is omitted', { meta: { guards: ['R407.9'] } }, () => {
    const body = (p: typeof QWEN, r: Parameters<typeof buildBody>[1]) => JSON.stringify(buildBody(p, r));
    // Byte-for-byte unchanged for grade, follow-up, and practice requests (no answerTokens set).
    expect(body(QWEN, { prompt: 'grade', images: req.images, effort: 'low' })).toBe(JSON.stringify({
      model: 'qwen3.8-flash',
      messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAA' } }, { type: 'text', text: 'grade' }] }],
      response_format: { type: 'json_object' }, max_tokens: 8192 + 1024, enable_thinking: true, thinking_budget: 1024,
    }));
    expect(body(QWEN, { prompt: 'followup', effort: 'off' })).toBe(JSON.stringify({
      model: 'qwen3.8-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'followup' }] }],
      response_format: { type: 'json_object' }, max_tokens: 8192, enable_thinking: false,
    }));
    expect(body(DEEPSEEK, { prompt: 'practice', effort: 'low' })).toBe(JSON.stringify({
      model: 'deepseek-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'practice' }] }],
      response_format: { type: 'json_object' }, max_tokens: 8192 + 8192, thinking: { type: 'enabled' }, reasoning_effort: 'low',
    }));
  });
});

describe('extractUsage', () => {
  it('accepts only finite nonnegative usage counters and falls back on missing values', { meta: { guards: ['R383.64'] } }, () => {
    const raw = JSON.parse(JSON.stringify({
      prompt_tokens: 'synthetic private prompt',
      completion_tokens: 'synthetic private completion',
      total_tokens: 'synthetic private total',
      prompt_cache_hit_tokens: 'synthetic private cache hit',
      prompt_cache_miss_tokens: 'synthetic private cache miss',
      prompt_tokens_details: { cached_tokens: 'synthetic private cached' },
      completion_tokens_details: { reasoning_tokens: 'synthetic private reasoning' },
    }));
    expect(extractUsage(raw)).toEqual({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0 });
    expect(extractUsage({
      prompt_tokens: -1, completion_tokens: Number.NaN, prompt_cache_hit_tokens: 12,
      prompt_tokens_details: { cached_tokens: Infinity }, completion_tokens_details: { reasoning_tokens: -Infinity },
    })).toEqual({ inputTokens: 0, cachedInputTokens: 12, outputTokens: 0, reasoningTokens: 0 });
    expect(extractUsage({ prompt_tokens_details: { cached_tokens: 0 }, prompt_cache_hit_tokens: 12 }).cachedInputTokens).toBe(0);
  });
  it('DeepSeek usage (fields per api-docs.deepseek.com create-chat-completion)', () => {
    expect(extractUsage({
      prompt_tokens: 1800, completion_tokens: 700, total_tokens: 2500,
      prompt_cache_hit_tokens: 300, prompt_cache_miss_tokens: 1500, prompt_tokens_details: { cached_tokens: 300 },
      completion_tokens_details: { reasoning_tokens: 120 },
    })).toEqual({ inputTokens: 1800, cachedInputTokens: 300, outputTokens: 700, reasoningTokens: 120 });
  });
  it('Qwen usage without details', () => {
    expect(extractUsage({ prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200 }))
      .toEqual({ inputTokens: 1000, cachedInputTokens: 0, outputTokens: 200, reasoningTokens: 0 });
  });
  it('missing usage counts as zero', () => {
    expect(extractUsage(undefined)).toEqual({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0 });
  });
});

// The real SDK client against a server on this machine: a per-request maxRetries and signal reach it.
describe('makeCompatProvider', () => {
  it('passes no request option for a call that sets neither, as every call but the note pick does', { meta: { guards: ['R243.7'] } }, () => {
    expect(requestOptions(req)).toEqual({});
    expect(Object.keys(requestOptions({ ...req, signal: undefined, maxRetries: undefined }))).toEqual([]);
  });
  const against = async (answer: RequestListener, run: (complete: ReturnType<typeof makeCompatProvider>['complete']) => Promise<void>) => {
    const server = createServer(answer);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try { await run(makeCompatProvider({ ...DEEPSEEK, baseURL }, 'test-key').complete); } finally { server.closeAllConnections(); server.close(); }
  };
  it('sends one request only when the call allows no retry', { meta: { guards: ['R243.5'] } }, async () => {
    const hits: string[] = [];
    await against((q, res) => { hits.push(q.url!); res.writeHead(500, { 'retry-after-ms': '1' }).end(); }, async (complete) => {
      await expect(complete({ prompt: 'p', effort: 'low', maxRetries: 0 })).rejects.toThrow(/500/);
      expect(hits).toHaveLength(1);
      await expect(complete({ prompt: 'p', effort: 'low' })).rejects.toThrow(/500/);
      expect(hits).toHaveLength(3); // other calls keep the client's one retry
    });
  });
  it('ends a hung request when the caller aborts it', { meta: { guards: ['R243.6'] }, timeout: 30_000 }, async () => {
    const closed: boolean[] = [];
    await against((_q, res) => { res.on('close', () => closed.push(true)); }, async (complete) => {
      const call = new AbortController();
      setTimeout(() => call.abort(), 50);
      await expect(complete({ prompt: 'p', effort: 'low', maxRetries: 0, signal: call.signal })).rejects.toThrow(/aborted/i);
      await expect.poll(() => closed, { timeout: 10_000 }).toEqual([true]);
    });
  });
});
