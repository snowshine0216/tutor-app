import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadSpeechReply, qwenSpeechProvider } from './speech';

afterEach(() => vi.useRealTimers());

const withHalfBodyServer = async (endBody: boolean, run: (baseURL: string) => Promise<void>) => {
  const sockets = new Set<Socket>();
  const handler = (_req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.write('{"choices":[{"message":{"content":"你好');
    if (endBody) res.end();
  };
  const server = createServer(handler);
  server.on('connection', (sock) => { sockets.add(sock); sock.on('close', () => sockets.delete(sock)); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    sockets.forEach((sock) => sock.destroy());
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

const okReply = () => new Response(JSON.stringify({
  choices: [{ message: { content: '今天去公园' } }],
  usage: { prompt_tokens: 175, prompt_tokens_details: { audio_tokens: 175, text_tokens: 0 }, completion_tokens: 30, total_tokens: 205, seconds: 7 },
}), { status: 200, headers: { 'content-type': 'application/json' } });

const captureFetch = () => {
  const seen = { url: '', auth: '', body: {} as Record<string, unknown> };
  const fetchFn: typeof fetch = async (input, init) => {
    seen.url = String(input);
    seen.auth = new Headers(init?.headers).get('authorization') ?? '';
    seen.body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return okReply();
  };
  return { seen, fetchFn };
};

describe('qwenSpeechProvider', () => {
  it('posts a wav data URL to qwen3-asr-flash with enable_itn false and parses usage', async () => {
    const { seen, fetchFn } = captureFetch();
    const wav = Buffer.from('RIFFtest');
    const provider = qwenSpeechProvider({ apiKey: 'sk-test-key', baseURL: 'https://dashscope.example/compatible-mode/v1/', fetch: fetchFn });
    const res = await provider.listen(wav);
    expect([provider.id, provider.model]).toEqual(['qwen', 'qwen3-asr-flash']);
    expect([seen.url, seen.auth]).toEqual(['https://dashscope.example/compatible-mode/v1/chat/completions', 'Bearer sk-test-key']);
    expect(seen.body).toEqual({
      model: 'qwen3-asr-flash', stream: false, asr_options: { enable_itn: false },
      messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: `data:audio/wav;base64,${wav.toString('base64')}` } }] }],
    });
    expect(res).toMatchObject({ text: '今天去公园', seconds: 7, audioTokens: 175, outputTokens: 30 });
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('makes only one attempt on HTTP failure and throws a fixed error code without body text', async () => {
    let calls = 0;
    const secret = '秘密日记句子不要泄露';
    const provider = qwenSpeechProvider({ apiKey: 'k', fetch: async () => { calls += 1; return new Response(`bad: ${secret}`, { status: 500 }); } });
    const err = await provider.listen(Buffer.from('wav')).catch((e: Error) => e);
    expect([calls, (err as Error).message]).toEqual([1, 'speech_http_500']);
    expect((err as Error).message).not.toContain(secret);
  });

  it('times out after 30 s with no retry', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const fetchFn: typeof fetch = (_input, init) => {
      calls += 1;
      return new Promise<Response>((_res, rej) => { init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))); });
    };
    const pending = qwenSpeechProvider({ apiKey: 'k', fetch: fetchFn }).listen(Buffer.from('wav')).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(30_000);
    expect([calls, ((await pending) as Error).message]).toEqual([1, 'speech_timeout']);
  });

  it('leaves seconds undefined when usage omits or invalidates it', async () => {
    const fetchFn: typeof fetch = async () => new Response(JSON.stringify({
      choices: [{ message: { content: '你好' } }],
      usage: { prompt_tokens: 10, completion_tokens: 2 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    const res = await qwenSpeechProvider({ apiKey: 'k', fetch: fetchFn }).listen(Buffer.from('wav'));
    expect(res.seconds).toBeUndefined();
  });

  it('times out with speech_timeout when server sends headers and stalls mid-body', { timeout: 2000 }, async () => {
    await withHalfBodyServer(false, async (baseURL) => {
      const t0 = Date.now();
      const provider = qwenSpeechProvider({ apiKey: 'k', baseURL, timeoutMs: 150 });
      const err = await provider.listen(Buffer.from('wav')).catch((e: Error) => e);
      expect((err as Error).message).toBe('speech_timeout');
      expect(Date.now() - t0).toBeLessThan(1000);
    });
  });

const replyWithReason = (finishReason: unknown, seconds?: number) => new Response(JSON.stringify({
  choices: [{ ...(finishReason === undefined ? {} : { finish_reason: finishReason }), message: { content: '今天去公园' } }],
  usage: { prompt_tokens: 175, prompt_tokens_details: { audio_tokens: 175 }, completion_tokens: 30, ...(seconds === undefined ? {} : { seconds }) },
}), { status: 200, headers: { 'content-type': 'application/json' } });

  it('throws speech_bad_reply when server closes mid-body with broken JSON', { timeout: 2000 }, async () => {
    await withHalfBodyServer(true, async (baseURL) => {
      const provider = qwenSpeechProvider({ apiKey: 'k', baseURL, timeoutMs: 500 });
      const err = await provider.listen(Buffer.from('wav')).catch((e: Error) => e);
      expect((err as Error).message).toBe('speech_bad_reply');
    });
  });

  it('throws speech_cut_off with billed seconds when finish_reason is length or content_filter', { meta: { guards: ['R383.79'] } }, async () => {
    for (const reason of ['length', 'content_filter']) {
      const billed = await qwenSpeechProvider({ apiKey: 'k', fetch: async () => replyWithReason(reason, 7) })
        .listen(Buffer.from('wav')).catch((e: unknown) => e);
      expect(billed).toBeInstanceOf(BadSpeechReply);
      expect([(billed as BadSpeechReply).message, (billed as BadSpeechReply).seconds]).toEqual(['speech_cut_off', 7]);
      const unpriced = await qwenSpeechProvider({ apiKey: 'k', fetch: async () => replyWithReason(reason) })
        .listen(Buffer.from('wav')).catch((e: unknown) => e);
      expect(unpriced).toBeInstanceOf(BadSpeechReply);
      expect([(unpriced as BadSpeechReply).message, (unpriced as BadSpeechReply).seconds]).toEqual(['speech_cut_off', undefined]);
    }
  });

  it('accepts speech replies when finish_reason is stop, missing, or null', { meta: { guards: ['R383.80'] } }, async () => {
    for (const reason of ['stop', undefined, null]) {
      const res = await qwenSpeechProvider({ apiKey: 'k', fetch: async () => replyWithReason(reason, 7) })
        .listen(Buffer.from('wav'));
      expect(res).toMatchObject({ text: '今天去公园', seconds: 7, audioTokens: 175, outputTokens: 30 });
    }
  });
});
