import { afterEach, expect, it, vi } from 'vitest';
import { qwenSpeechProvider } from '../dictation/speech';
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
