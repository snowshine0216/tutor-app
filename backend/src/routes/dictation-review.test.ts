import { expect, it, vi } from 'vitest';
import type { CompleteResult } from '../brain/types';
import { qwenSpeechProvider } from '../dictation/speech';
import { wavFromPcm } from '../voice/wav';
import { makeDictationApp, okBrain, speechStub, wavBase64 } from './dictation-test-helpers';

type World = Awaited<ReturnType<typeof makeDictationApp>>;
const dictate = (s: World, audio = wavBase64(1)) =>
  s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio } });

it('sends a new WAV built only from the validated PCM samples', { meta: { guards: ['R383.7'] } }, async () => {
  const pcm = Buffer.alloc(32_000, 42);
  const canonical = wavFromPcm(pcm, 16_000);
  const oversized = Buffer.concat([canonical, Buffer.alloc(299 * pcm.length, 1)]);
  const asr = speechStub('今天去公园');
  const listen = vi.fn(asr.listen);
  const s = await makeDictationApp({ speech: () => ({ ...asr, listen }) });
  try {
    const res = await dictate(s, oversized.toString('base64'));
    expect(res.statusCode).toBe(200);
    expect(listen).toHaveBeenCalledTimes(1);
    expect(listen.mock.calls[0][0].length).toBe(canonical.length);
    expect(listen.mock.calls[0][0].equals(canonical)).toBe(true);
  } finally { await s.close(); }
});

it('treats punctuation and symbols alone as silence before correction', { meta: { guards: ['R383.8'] } }, async () => {
  const brain = vi.fn();
  const s = await makeDictationApp({ speech: () => speechStub(' 。 ！？😊 '), brain: okBrain('{"text":"x"}', brain) });
  try {
    const res = await dictate(s);
    expect([res.statusCode, res.json().code]).toEqual([422, 'nothing_heard']);
    expect(brain).not.toHaveBeenCalled();
    expect(s.db.prepare('SELECT purpose FROM usage').all()).toEqual([{ purpose: 'dictation' }]);
  } finally { await s.close(); }
});

const failedReply = async (seconds: number | undefined) => {
  const fetch = vi.fn(async () => Response.json({ choices: [{ message: { content: { text: 'unusable' } } }], usage: { seconds } }));
  const s = await makeDictationApp({ speech: () => qwenSpeechProvider({ apiKey: 'fixture', fetch }) });
  try {
    const res = await dictate(s);
    expect([res.statusCode, res.json().code]).toEqual([502, 'speech_failed']);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [row] = s.db.prepare('SELECT purpose, ok, error, cost, currency, meta FROM usage').all();
    expect(row).toMatchObject({ purpose: 'dictation', ok: 0, error: 'speech_bad_reply', currency: 'CNY' });
    return { cost: Number(row.cost), meta: JSON.parse(String(row.meta)) };
  } finally { await s.close(); }
};

it('bills unusable speech replies by provider seconds and marks missing seconds unpriced', { meta: { guards: ['R383.9'] } }, async () => {
  expect(await failedReply(7)).toEqual({ cost: expect.closeTo(0.00182, 9), meta: { private: true, seconds: 7 } });
  expect(await failedReply(undefined)).toEqual({ cost: 0, meta: { private: true, unpriced: true } });
});

const withFinishReason = async (finishReason: CompleteResult['finishReason']) => {
  const brain = okBrain('{"text":"今天去公园"}');
  const s = await makeDictationApp({
    speech: () => speechStub('今天去公圆'),
    brain: { ...brain, complete: async (req) => ({ ...await brain.complete(req), finishReason }) },
  });
  try {
    expect((await dictate(s)).statusCode).toBe(200);
    return String(s.db.prepare("SELECT meta FROM usage WHERE purpose = 'dictation-fix'").get()?.meta);
  } finally { await s.close(); }
};

it('stores only allowlisted finish reasons in private correction rows', { meta: { guards: ['R383.10'] } }, async () => {
  for (const reason of ['stop', 'length', 'content_filter', 'tool_calls']) {
    expect(JSON.parse(await withFinishReason(reason))).toMatchObject({ private: true, finishReason: reason });
  }
  const secret = '合成测试句子不得存放';
  const meta = await withFinishReason(secret);
  expect(JSON.parse(meta)).toMatchObject({ private: true, finishReason: 'other' });
  expect(meta).not.toContain(secret);
  expect(JSON.parse(await withFinishReason(null))).toMatchObject({ finishReason: 'other' });
});
