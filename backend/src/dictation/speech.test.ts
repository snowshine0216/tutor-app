import { afterEach, describe, expect, it, vi } from 'vitest';
import { qwenSpeechProvider } from './speech';

afterEach(() => vi.useRealTimers());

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
});
