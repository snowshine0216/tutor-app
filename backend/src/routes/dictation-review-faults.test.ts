import { afterEach, expect, it, vi } from 'vitest';
import { makeCompatProvider } from '../brain/providers/openai-compatible';
import { QWEN } from '../brain/providers/qwen';
import { qwenSpeechProvider } from '../dictation/speech';
import { brainCost, speechCost } from '../usage/cost';
import { makeDictationApp, okBrain, speechStub, wavBase64 } from './dictation-test-helpers';

afterEach(() => vi.restoreAllMocks());

type World = Awaited<ReturnType<typeof makeDictationApp>>;
const dictate = (s: World, audio = wavBase64(1)) =>
  s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio } });

it('keeps successful dictation text out of the console and server logs', { meta: { guards: ['R383.48'] } }, async () => {
  const heard = '今天去公圆看着飞鸟';
  const text = '今天去公园看着飞鸟';
  const logChunks: string[] = [];
  const consoleLog = (['log', 'info', 'debug', 'warn', 'error'] as const)
    .map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  const s = await makeDictationApp({ speech: () => speechStub(heard), brain: okBrain(JSON.stringify({ text })), logChunks });
  try {
    const res = await dictate(s);
    expect([res.statusCode, res.json()]).toEqual([200, { heard, text, corrected: true }]);
    expect(logChunks.join('')).toContain('/api/dictation');
    const logs = logChunks.join('') + JSON.stringify(consoleLog.flatMap((spy) => spy.mock.calls));
    expect(logs).not.toContain(heard);
    expect(logs).not.toContain(text);
  } finally { await s.close(); }
});

const fakeQwenFetch = (heard: string): typeof fetch => async () => new Response(JSON.stringify({
  choices: [{ message: { content: heard } }],
  usage: { prompt_tokens: 175, prompt_tokens_details: { audio_tokens: 175 }, completion_tokens: 30, seconds: 7 },
}), { status: 200, headers: { 'content-type': 'application/json' } });

const spyConsole = () => (['log', 'info', 'debug', 'warn', 'error'] as const)
  .map((level) => vi.spyOn(console, level).mockImplementation(() => {}));

it('keeps successful dictation text out of the console and server logs through qwenSpeechProvider', { meta: { guards: ['R383.65'] } }, async () => {
  const heard = '今天去公圆看着飞鸟';
  const text = '今天去公园看着飞鸟';
  const logChunks: string[] = [];
  const consoleLog = spyConsole();
  const speech = () => qwenSpeechProvider({ apiKey: 'sk-fake-key', baseURL: 'https://dashscope.example/v1', fetch: fakeQwenFetch(heard) });
  const s = await makeDictationApp({ speech, brain: okBrain(JSON.stringify({ text })), logChunks });
  try {
    const res = await dictate(s);
    expect([res.statusCode, res.json()]).toEqual([200, { heard, text, corrected: true }]);
    expect(logChunks.join('')).toContain('/api/dictation');
    expect(consoleLog.flatMap((spy) => spy.mock.calls)).toEqual([]);
    expect(logChunks.join('')).not.toContain(heard);
    expect(logChunks.join('')).not.toContain(text);
  } finally { await s.close(); }
});

it('chooses Qwen with effort off for correction', { meta: { guards: ['R383.49'] } }, async () => {
  const pickBrain = vi.fn(() => ({ provider: okBrain('{"text":"今天去公园"}'), effort: 'off' as const }));
  const s = await makeDictationApp({ speech: () => speechStub('今天去公圆'), pickBrain });
  try {
    expect((await dictate(s)).json().corrected).toBe(true);
    expect(pickBrain).toHaveBeenCalledExactlyOnceWith({ provider: 'qwen', effort: 'off' });
  } finally { await s.close(); }
});

it('rejects base64 junk that a permissive decoder would ignore', { meta: { guards: ['R383.50'] } }, async () => {
  const listened = vi.fn();
  const s = await makeDictationApp({ speech: () => speechStub('今天去公园', listened) });
  try {
    const res = await dictate(s, wavBase64(1) + '!!!!');
    expect([res.statusCode, res.json().code]).toEqual([400, 'bad_audio']);
    expect(listened).not.toHaveBeenCalled();
  } finally { await s.close(); }
});

it('accepts 121 seconds of PCM and refuses one sample more', { meta: { guards: ['R383.51'] } }, async () => {
  const listened = vi.fn();
  const s = await makeDictationApp({ speech: () => speechStub('今天去公园', listened) });
  try {
    const refused = await dictate(s, wavBase64(121 + 1 / 16_000));
    expect([refused.statusCode, refused.json().code]).toEqual([400, 'bad_audio']);
    expect(listened).not.toHaveBeenCalled();
    expect((await dictate(s, wavBase64(121))).statusCode).toBe(200);
    expect(listened).toHaveBeenCalledTimes(1);
  } finally { await s.close(); }
});

const speechJsonFetch = (content: string, finishReason: string, seconds: number) => vi.fn<typeof fetch>(async () => Response.json({
  choices: [{ finish_reason: finishReason, message: { content } }],
  usage: { prompt_tokens: 175, prompt_tokens_details: { audio_tokens: 175 }, completion_tokens: 30, seconds },
}));

const brainJsonFetch = (content: string, finishReason: string) => vi.fn<typeof fetch>(async () => Response.json({
  id: 'cmpl-fake', object: 'chat.completion', created: 1, model: QWEN.model,
  choices: [{ index: 0, finish_reason: finishReason, message: { role: 'assistant', content } }],
  usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
}));

const expectNoTextLeaked = (rows: unknown, logChunks: string[], consoleSpies: ReturnType<typeof spyConsole>, texts: string[]) => {
  const combined = JSON.stringify(rows) + logChunks.join('') + JSON.stringify(consoleSpies.flatMap((spy) => spy.mock.calls));
  for (const t of texts) expect(combined).not.toContain(t);
};

const withRealAdapters = async (
  speechFetch: typeof fetch,
  brainFetch: typeof fetch,
  run: (s: World, logChunks: string[], consoleSpies: ReturnType<typeof spyConsole>) => Promise<void>,
) => {
  const logChunks: string[] = [];
  const consoleSpies = spyConsole();
  const speech = () => qwenSpeechProvider({ apiKey: 'sk-fake', baseURL: 'https://dashscope.example/v1', fetch: speechFetch });
  const brain = makeCompatProvider(QWEN, 'sk-fake', { fetch: brainFetch });
  const s = await makeDictationApp({ speech, brain, logChunks });
  try { await run(s, logChunks, consoleSpies); } finally { await s.close(); }
};

const usageRowsOf = (s: World) =>
  s.db.prepare('SELECT purpose, ok, error, cost, currency, meta FROM usage ORDER BY id').all() as Array<Record<string, unknown>>;

it('returns 502 without calling correction when real speech adapter receives length or content_filter', { meta: { guards: ['R383.83'] } }, async () => {
  const spoken = '秘密语音测试句子甲';
  for (const reason of ['length', 'content_filter']) {
    const speechFetch = speechJsonFetch(spoken, reason, 7);
    const brainFetch = brainJsonFetch(JSON.stringify({ text: '不该调用' }), 'stop');
    await withRealAdapters(speechFetch, brainFetch, async (s, logChunks, consoleSpies) => {
      const res = await dictate(s);
      expect([res.statusCode, res.json().code]).toEqual([502, 'speech_failed']);
      expect(res.body).not.toContain(spoken);
      expect([speechFetch.mock.calls.length, brainFetch.mock.calls.length]).toEqual([1, 0]);
      const rows = usageRowsOf(s);
      expect(rows).toMatchObject([{ purpose: 'dictation', ok: 0, error: 'speech_cut_off', currency: 'CNY', cost: expect.closeTo(speechCost('qwen3-asr-flash', 7).cost, 9), meta: '{"private":true,"seconds":7}' }]);
      expectNoTextLeaked(rows, logChunks, consoleSpies, [spoken, '不该调用']);
    });
  }
});

it('returns heard text and marks correction row failed when real brain adapter receives length or content_filter', { meta: { guards: ['R383.84'] } }, async () => {
  const [heard, fixed] = ['今天去公圆看小鸟', '今天去公园看小鸟'];
  const expectedCost = brainCost(QWEN.model, { inputTokens: 100, cachedInputTokens: 0, outputTokens: 20 }, new Date()).cost;
  expect(expectedCost).toBeGreaterThan(0);
  for (const reason of ['length', 'content_filter']) {
    const speechFetch = speechJsonFetch(heard, 'stop', 7);
    const brainFetch = brainJsonFetch(JSON.stringify({ text: fixed }), reason);
    await withRealAdapters(speechFetch, brainFetch, async (s, logChunks, consoleSpies) => {
      const res = await dictate(s);
      expect([res.statusCode, res.json()]).toEqual([200, { heard, text: heard, corrected: false }]);
      expect([speechFetch.mock.calls.length, brainFetch.mock.calls.length]).toEqual([1, 1]);
      const rows = usageRowsOf(s);
      expect(rows.map((r) => [r.purpose, r.ok])).toEqual([['dictation', 1], ['dictation-fix', 0]]);
      expect(rows[1]).toMatchObject({ error: 'cut_off', cost: expect.closeTo(expectedCost, 9) });
      expect(JSON.parse(String(rows[1].meta))).toMatchObject({ private: true, finishReason: reason });
      expectNoTextLeaked(rows, logChunks, consoleSpies, [heard, fixed]);
    });
  }
});
