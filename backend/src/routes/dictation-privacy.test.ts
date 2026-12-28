import { describe, expect, it } from 'vitest';
import { openDb } from '../store/db';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import type { BrainProvider } from '../brain/types';
import { rowToSpan, type StoredUsageRow } from '../tracing/span';
import { makeDictationApp, okBrain, speechStub, wavBase64 } from './dictation-test-helpers';

const toStoredRow = (r: Record<string, unknown>): StoredUsageRow => ({
  id: r.id as number, ts: r.ts as number, kind: r.kind as 'brain' | 'voice' | 'video',
  provider: r.provider as string, model: r.model as string, effort: (r.effort as string | null) ?? null,
  purpose: r.purpose as string, inputTokens: r.input_tokens as number, cachedInputTokens: r.cached_input_tokens as number,
  outputTokens: r.output_tokens as number, reasoningTokens: r.reasoning_tokens as number,
  inputAudioTokens: r.input_audio_tokens as number, cachedAudioTokens: r.cached_audio_tokens as number,
  outputAudioTokens: r.output_audio_tokens as number, cost: r.cost as number, currency: r.currency as string,
  latencyMs: (r.latency_ms as number | null) ?? null, ok: r.ok === 1, error: (r.error as string | null) ?? null,
  ref: (r.ref as string | null) ?? null, code: (r.code as string | null) ?? null,
  meta: typeof r.meta === 'string' ? JSON.parse(r.meta) : {},
});

const SECRET = '唯一隐私句子去公圆九八七';
const FIXED = '唯一隐私句子去公园九八七';

const assertNoLeak = async (s: Awaited<ReturnType<typeof makeDictationApp>>, logs: string, audio: string, name: string) => {
  const rawRows = s.db.prepare('SELECT * FROM usage ORDER BY id').all() as Array<Record<string, unknown>>;
  const callsBody = (await s.app.inject({ method: 'GET', url: '/api/usage/calls' })).body;
  const traceBodies = await Promise.all(rawRows.map(async (r) => (await s.app.inject({ method: 'GET', url: `/api/trace/${r.id}` })).json()));
  const spans = rawRows.map((r) => rowToSpan(toStoredRow(r), 'db-test', { host: '127.0.0.1', port: 8787 }));
  const combined = JSON.stringify({ rawRows, callsBody, traceBodies, spans, logs });
  expect(combined, name).not.toContain(SECRET);
  expect(combined, name).not.toContain(FIXED);
  expect(combined, name).not.toContain(audio.slice(0, 40));
  expect(traceBodies.every((t) => t.hasPrompt === false), name).toBe(true);
  expect((await s.app.inject({ method: 'POST', url: `/api/trace/${rawRows[1].id}/replay` })).statusCode, name).toBe(410);
};

const checkMode = async (brain: BrainProvider, expectedCorrected: boolean, name: string) => {
  const audio = wavBase64(1);
  const logChunks: string[] = [];
  const s = await makeDictationApp({ speech: () => speechStub(SECRET), brain, logChunks });
  try {
    const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio } });
    expect([res.statusCode, res.json().corrected], name).toEqual([200, expectedCorrected]);
    const logs = logChunks.join('');
    expect(logs, name).toContain('/api/dictation');
    await assertNoLeak(s, logs, audio, name);
  } finally { await s.close(); }
};

const PRACTICE_REPLY = JSON.stringify({ items: [1, 2, 3, 4, 5, 6].map((l) => ({
  level: l,
  q_zh: l % 3 === 1 ? `9 + ${l} = ?` : l % 3 === 2 ? `□ + 1 = ${10 + l}` : `小猫有9条鱼，又得到${l}条，一共有几条？`,
  q_en: '', answer: String(9 + l), check: { kind: 'arith', expr: `9+${l}` }, choices: [],
})) });

describe('dictation privacy (V6)', () => {
  it('never leaks heard, corrected or provider-echoed text into usage, calls, trace, replay, Phoenix span or server log', async () => {
    await checkMode(okBrain(`{"text":"${FIXED}"}`), true, 'success');
    await checkMode(okBrain(`bad json echoing ${SECRET}`), false, 'unreadable');
    await checkMode({ id: 'qwen', model: 'qwen3.8-flash', complete: async () => { throw new Error(`provider echoed ${SECRET}`); } }, false, 'failure');
  });

  it('keeps normal practice calls storing their prompt and reply byte-for-byte', async () => {
    const db = openDb(':memory:');
    const brain: BrainProvider = {
      id: 'qwen', model: 'qwen3.8-flash',
      complete: async () => ({ text: PRACTICE_REPLY, usage: { inputTokens: 50, cachedInputTokens: 0, outputTokens: 20 }, latencyMs: 10 }),
    };
    const pick = () => ({ provider: brain, effort: 'off' as const });
    const app = await buildServer({ config: testConfig({}), db, brainFor: pick, pickBrain: pick });
    try {
      expect((await app.inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: '10以内加法' } })).statusCode).toBe(200);
      const row = db.prepare("SELECT id, meta FROM usage WHERE purpose = 'practice'").get() as { id: number; meta: string };
      const meta = JSON.parse(row.meta) as { prompt: string; reply: string };
      expect([meta.prompt.includes('10以内加法'), meta.reply]).toEqual([true, PRACTICE_REPLY]);
      expect((await app.inject({ method: 'GET', url: `/api/trace/${row.id}` })).json().hasPrompt).toBe(true);
    } finally { await app.close(); db.close(); }
  });
});
