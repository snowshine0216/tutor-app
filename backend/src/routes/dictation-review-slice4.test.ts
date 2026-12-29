import { expect, it, vi } from 'vitest';
import { qwenSpeechProvider } from '../dictation/speech';
import { makeDictationApp, okBrain, speechStub, wavBase64 } from './dictation-test-helpers';

type World = Awaited<ReturnType<typeof makeDictationApp>>;
const dictate = (s: World, audio = wavBase64(1)) =>
  s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio } });

it('returns corrected text and logs one safe warning when usage writes fail', { meta: { guards: ['R383.35'] } }, async () => {
  const logChunks: string[] = [];
  const heard = '今天去公圆看鸟';
  const text = '今天去公园看鸟';
  const s = await makeDictationApp({ speech: () => speechStub(heard), brain: okBrain(JSON.stringify({ text })), logChunks });
  try {
    s.db.exec("CREATE TRIGGER fail_voice_usage BEFORE INSERT ON usage BEGIN SELECT RAISE(ABORT, 'synthetic ledger detail'); END");
    const res = await dictate(s);
    expect([res.statusCode, res.json()]).toEqual([200, { heard, text, corrected: true }]);
    const lines = logChunks.join('').trim().split('\n').map((line) => JSON.parse(line));
    expect(lines.filter((line) => line.level >= 40).map((line) => line.msg)).toEqual(['dictation_usage_write_failed']);
    const logs = logChunks.join('');
    for (const privateText of [heard, text, 'synthetic ledger detail']) expect(logs).not.toContain(privateText);
  } finally { await s.close(); }
});

const checkUnpriced = async (fetch: typeof globalThis.fetch, error: string) => {
  const provider = qwenSpeechProvider({ apiKey: 'fixture', fetch, timeoutMs: 10 });
  const s = await makeDictationApp({ speech: () => provider });
  try {
    expect((await dictate(s)).statusCode).toBe(502);
    expect(s.db.prepare('SELECT ok, cost, error, meta FROM usage').all()).toEqual([
      { ok: 0, cost: 0, error, meta: '{"private":true,"unpriced":true}' },
    ]);
  } finally { await s.close(); }
};

it('marks non-JSON successful speech replies and in-flight speech timeouts unpriced', { meta: { guards: ['R383.36'] } }, async () => {
  await checkUnpriced(async () => new Response('not JSON', { status: 200 }), 'speech_bad_reply');
  const stall: typeof fetch = vi.fn((_input, init) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('scripted deadline')));
  }));
  await checkUnpriced(stall, 'speech_timeout');
  expect(stall).toHaveBeenCalledTimes(1);
});

const formatWav = (format: number, subtype?: number) => {
  const buf = Buffer.from(wavBase64(1), 'base64');
  if (subtype === undefined) {
    buf.writeUInt16LE(format, 20);
    return buf.toString('base64');
  }
  const extension = Buffer.from('16001000000000000100000000001000800000aa00389b71', 'hex');
  extension.writeUInt32LE(subtype, 8);
  const extended = Buffer.concat([buf.subarray(0, 36), extension, buf.subarray(36)]);
  extended.writeUInt32LE(extended.length - 8, 4);
  extended.writeUInt32LE(16 + extension.length, 16);
  extended.writeUInt16LE(format, 20);
  return extended.toString('base64');
};

it('accepts integer PCM and rejects non-PCM WAV codecs before speech', { meta: { guards: ['R383.37'] } }, async () => {
  const listened = vi.fn();
  const s = await makeDictationApp({ speech: () => speechStub('今天去公园', listened) });
  try {
    for (const audio of [formatWav(3), formatWav(7), formatWav(0xfffe, 3), formatWav(0xfffe)]) {
      const res = await dictate(s, audio);
      expect([res.statusCode, res.json().code]).toEqual([400, 'bad_audio']);
    }
    expect(listened).not.toHaveBeenCalled();
    expect((await dictate(s, formatWav(1))).statusCode).toBe(200);
    expect((await dictate(s, formatWav(0xfffe, 1))).statusCode).toBe(200);
    expect(listened).toHaveBeenCalledTimes(2);
  } finally { await s.close(); }
});
