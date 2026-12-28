import { afterEach, describe, expect, it, vi } from 'vitest';
import { speechCost } from '../usage/cost';
import { SPEECH_PRICES } from '../usage/prices';
import { fakeHeaderWav, makeDictationApp, okBrain, speechStub, wavBase64 } from './dictation-test-helpers';

afterEach(() => vi.useRealTimers());

const BAD_AUDIO = [
  ['not base64/wav', Buffer.from('not a wav').toString('base64')],
  ['8 kHz sample rate', wavBase64(1, { sampleRate: 8_000 })],
  ['stereo', wavBase64(1, { channels: 2 })],
  ['8-bit depth', wavBase64(1, { bits: 8 })],
  ['shorter than 0.3 s', wavBase64(0.2)],
  ['longer than 121 s', wavBase64(121.1)],
  ['header lies about length (empty data)', fakeHeaderWav(160_000, 0)],
  ['header lies about length (0.1 s data)', fakeHeaderWav(160_000, 3_200)],
] as const;

describe('POST /api/dictation', () => {
  it('transcribes and corrects in two ledger rows sharing one ref, billing provider seconds', async () => {
    const counts = { speech: 0, brain: 0 };
    const s = await makeDictationApp({
      speech: () => speechStub('今天去公圆', () => { counts.speech += 1; }),
      brain: okBrain('{"text":"今天去公园"}', () => { counts.brain += 1; }),
    });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
      expect([res.statusCode, res.json(), counts]).toEqual([200, { heard: '今天去公圆', text: '今天去公园', corrected: true }, { speech: 1, brain: 1 }]);
      const rows = s.db.prepare('SELECT purpose, ref, cost, currency, input_audio_tokens, output_tokens, meta FROM usage ORDER BY id').all() as Array<Record<string, unknown>>;
      expect(rows.map((r) => r.purpose)).toEqual(['dictation', 'dictation-fix']);
      expect([Boolean(rows[0].ref), rows[0].ref === rows[1].ref]).toEqual([true, true]);
      expect(rows[0]).toMatchObject({ currency: 'CNY', input_audio_tokens: 175, output_tokens: 30 });
      expect([rows[0].cost, speechCost('qwen3-asr-flash', 36).cost]).toEqual([expect.closeTo(7 * 0.00026, 9), expect.closeTo(0.00936, 9)]);
      expect(JSON.parse(String(rows[0].meta))).toEqual({ private: true, seconds: 7 });
      expect(SPEECH_PRICES['qwen3-asr-flash'].perSecondCny).toBe(0.00026);
    } finally { await s.close(); }
  });

  it('bills provider usage seconds instead of WAV length (11.8 s clip reported as 11 s)', async () => {
    const s = await makeDictationApp({
      speech: () => ({
        id: 'qwen', model: 'qwen3-asr-flash',
        listen: async () => ({ text: '今天去公圆', seconds: 11, audioTokens: 200, outputTokens: 20, latencyMs: 500 }),
      }),
      brain: okBrain('{"text":"今天去公园"}'),
    });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(11.8) } });
      expect(res.statusCode).toBe(200);
      const row = s.db.prepare("SELECT cost, currency, meta FROM usage WHERE purpose = 'dictation'").get() as Record<string, unknown>;
      expect(row.cost as number).toBeCloseTo(11 * 0.00026, 9);
      expect(JSON.parse(String(row.meta))).toMatchObject({ seconds: 11 });
    } finally { await s.close(); }
  });

  it('marks dictation row unpriced with cost 0 when provider omits seconds', async () => {
    const s = await makeDictationApp({
      speech: () => ({
        id: 'qwen', model: 'qwen3-asr-flash',
        listen: async () => ({ text: '今天去公圆', seconds: undefined, audioTokens: 100, outputTokens: 10, latencyMs: 300 }),
      }),
      brain: okBrain('{"text":"今天去公园"}'),
    });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(2) } });
      expect(res.statusCode).toBe(200);
      const row = s.db.prepare("SELECT cost, currency, meta FROM usage WHERE purpose = 'dictation'").get() as Record<string, unknown>;
      expect(row.cost).toBe(0);
      const meta = JSON.parse(String(row.meta)) as Record<string, unknown>;
      expect(meta.unpriced).toBe(true);
      expect(meta.seconds).toBeUndefined();
    } finally { await s.close(); }
  });

  it('includes dictation cost in /api/usage/summary totals', async () => {
    const s = await makeDictationApp({
      speech: () => ({
        id: 'qwen', model: 'qwen3-asr-flash',
        listen: async () => ({ text: '今天去公圆', seconds: 36, audioTokens: 300, outputTokens: 30, latencyMs: 400 }),
      }),
      brain: okBrain('{"text":"今天去公园"}'),
    });
    try {
      expect((await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(2) } })).statusCode).toBe(200);
      const summary = (await s.app.inject({ method: 'GET', url: '/api/usage/summary?period=today' })).json() as {
        child: { cny: number }; byPurpose: Array<{ key: string; cny: number }>;
      };
      expect(summary.byPurpose.find((p) => p.key === 'dictation')?.cny).toBeCloseTo(0.00936, 9);
      expect(summary.child.cny).toBeGreaterThanOrEqual(0.00936);
    } finally { await s.close(); }
  });

  it.each(BAD_AUDIO)('refuses %s with 400 bad_audio and zero paid calls', async (_label, audio) => {
    const counts = { speech: 0, brain: 0 };
    const s = await makeDictationApp({
      speech: () => speechStub('你好', () => { counts.speech += 1; }),
      brain: okBrain('{"text":"你好"}', () => { counts.brain += 1; }),
    });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio } });
      expect([res.statusCode, res.json().code, counts]).toEqual([400, 'bad_audio', { speech: 0, brain: 0 }]);
    } finally { await s.close(); }
  });

  it('returns 422 nothing_heard on silence and makes NO correction call', async () => {
    const counts = { speech: 0, brain: 0 };
    const s = await makeDictationApp({
      speech: () => speechStub('   ', () => { counts.speech += 1; }),
      brain: okBrain('{"text":"不该调用"}', () => { counts.brain += 1; }),
    });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
      expect([res.statusCode, res.json().code, counts]).toEqual([422, 'nothing_heard', { speech: 1, brain: 0 }]);
      expect((s.db.prepare('SELECT purpose FROM usage').all() as Array<{ purpose: string }>).map((r) => r.purpose)).toEqual(['dictation']);
    } finally { await s.close(); }
  });

  it('returns 502 speech_failed on provider error without making a correction call', async () => {
    let brainCalls = 0;
    const s = await makeDictationApp({
      speech: () => ({ id: 'qwen', model: 'qwen3-asr-flash', listen: async () => { throw new Error('speech_timeout'); } }),
      brain: okBrain('{"text":"x"}', () => { brainCalls += 1; }),
    });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
      expect([res.statusCode, res.json().code, brainCalls]).toEqual([502, 'speech_failed', 0]);
    } finally { await s.close(); }
  });

  it('returns 503 provider_unavailable naming the missing env var', async () => {
    const s = await makeDictationApp({ speech: () => ({ missing: 'DASHSCOPE_API_KEY' }) });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
      expect([res.statusCode, res.json()]).toEqual([503, { code: 'provider_unavailable', missing: 'DASHSCOPE_API_KEY' }]);
    } finally { await s.close(); }
  });

  it('returns heard text (corrected false) on correction failure', async () => {
    const s = await makeDictationApp({
      speech: () => speechStub('今天去公圆'),
      brain: { id: 'qwen', model: 'qwen3.8-flash', complete: async () => { throw new Error('boom'); } },
    });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
      expect([res.statusCode, res.json()]).toEqual([200, { heard: '今天去公圆', text: '今天去公圆', corrected: false }]);
    } finally { await s.close(); }
  });

  it('returns heard text (corrected false) on keepCorrection refusal', async () => {
    const s = await makeDictationApp({
      speech: () => speechStub('我有二十三个苹果'),
      brain: okBrain('{"text":"我有二十二个苹果"}'),
    });
    try {
      const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
      expect([res.statusCode, res.json()]).toEqual([200, { heard: '我有二十三个苹果', text: '我有二十三个苹果', corrected: false }]);
    } finally { await s.close(); }
  });

  it('returns heard text (corrected false) on correction timeout', async () => {
    vi.useFakeTimers();
    const s = await makeDictationApp({
      speech: () => speechStub('今天去公圆'),
      brain: { id: 'qwen', model: 'qwen3.8-flash', complete: () => new Promise(() => {}) },
    });
    try {
      const pending = s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
      await vi.advanceTimersByTimeAsync(8_000);
      const res = await pending;
      expect([res.statusCode, res.json()]).toEqual([200, { heard: '今天去公圆', text: '今天去公圆', corrected: false }]);
    } finally { await s.close(); }
  });
});
