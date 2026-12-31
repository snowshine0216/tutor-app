import { readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { BadSpeechReply } from '../dictation/speech';
import { rowToSpan, type StoredUsageRow } from '../tracing/span';
import { fakeHeaderWav, makeDictationApp, okBrain, speechStub, wavBase64 } from './dictation-test-helpers';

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

const listFiles = (dir: string) => readdirSync(dir).sort();
const BAD_PAYLOADS: unknown[] = [
  {}, { audio: '' }, { audio: wavBase64(1), extra: true }, { audio: wavBase64(1), ref: '   ' },
  { audio: wavBase64(1), ref: 'x'.repeat(81) }, { audio: 'not!base64===' },
  { audio: Buffer.from('not-a-wav').toString('base64') }, { audio: wavBase64(0.29) },
  { audio: wavBase64(60.05) }, { audio: wavBase64(1, { sampleRate: 8_000 }) },
  { audio: wavBase64(1, { channels: 2 }) }, { audio: wavBase64(1, { bits: 8 }) },
  { audio: fakeHeaderWav(999_999, 16_000) }, { audio: 'A'.repeat(2_200_000) },
];

const assertPhoenixSpan = (row: Record<string, unknown>) => {
  const stored = toStoredRow(row);
  expect([stored.kind, stored.purpose, stored.ref]).toEqual(['voice', 'talk-asr', 'session-abc-123']);
  expect(stored.cost).toBeGreaterThan(0);
  expect((stored.meta as { private?: boolean }).private).toBeUndefined();
  const span = rowToSpan(stored, 'db-test', { host: '127.0.0.1', port: 8787 });
  expect([span.name, span.attributes['input.value'], span.attributes['session.id']]).toEqual(['talk-asr', '5', 'session-abc-123']);
  expect(span.attributes.metadata.turns).toEqual([{ who: 'child', text: '5' }]);
};

describe('POST /api/talk/transcribe (T176 ASR)', () => {
  it('returns trimmed text without calling brain rewriter, works with followup OFF, records Phoenix span, and writes zero audio to disk', async () => {
    let brainCalls = 0;
    const h = await makeDictationApp({ env: { TUTOR_FOLLOWUP_ENABLED: '0' }, brain: okBrain('{"text":"不应调用"}', () => { brainCalls++; }), speech: () => speechStub('  5  ') });
    try {
      const before = listFiles(h.dataDir);
      const res = await h.app.inject({ method: 'POST', url: '/api/talk/transcribe', payload: { audio: wavBase64(0.3), ref: 'session-abc-123' } });
      expect([res.statusCode, res.json(), brainCalls, listFiles(h.dataDir)]).toEqual([200, { text: '5' }, 0, before]);
      const rows = h.db.prepare('SELECT * FROM usage ORDER BY id').all() as Array<Record<string, unknown>>;
      expect(rows).toHaveLength(1);
      assertPhoenixSpan(rows[0]);
    } finally { await h.close(); }
  });

  it('caps recognized text at 500 characters and allows omitting ref', async () => {
    const h = await makeDictationApp({ speech: () => speechStub('字'.repeat(620)) });
    try {
      const res = await h.app.inject({ method: 'POST', url: '/api/talk/transcribe', payload: { audio: wavBase64(60) } });
      expect(res.statusCode).toBe(200);
      expect(res.json().text).toHaveLength(500);
    } finally { await h.close(); }
  });

  it('rejects malformed, strict-extra, out-of-range, and fuzz WAV inputs with 400 bad_request', async () => {
    const listen = vi.fn();
    const h = await makeDictationApp({ speech: () => ({ id: 'qwen', model: 'qwen3-asr-flash', listen }) });
    try {
      for (const payload of BAD_PAYLOADS) {
        const res = await h.app.inject({ method: 'POST', url: '/api/talk/transcribe', payload: payload as Record<string, unknown> });
        expect([res.statusCode, res.json().code], JSON.stringify(payload).slice(0, 60)).toEqual([400, 'bad_request']);
      }
      expect(listen).not.toHaveBeenCalled();
    } finally { await h.close(); }
  });

  it('returns 503 when DASHSCOPE_API_KEY is missing', async () => {
    const h = await makeDictationApp({ speech: () => ({ missing: 'DASHSCOPE_API_KEY' }) });
    try {
      const res = await h.app.inject({ method: 'POST', url: '/api/talk/transcribe', payload: { audio: wavBase64(1) } });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({ code: 'provider_unavailable', missing: 'DASHSCOPE_API_KEY' });
    } finally { await h.close(); }
  });

  it('returns 422 nothing_heard on empty or punctuation-only speech and still records billing without turns', async () => {
    const h = await makeDictationApp({ speech: () => speechStub('  ...  ') });
    try {
      const res = await h.app.inject({ method: 'POST', url: '/api/talk/transcribe', payload: { audio: wavBase64(1), ref: 's1' } });
      expect(res.statusCode).toBe(422);
      expect(res.json().code).toBe('nothing_heard');
      const row = h.db.prepare('SELECT * FROM usage').get() as Record<string, unknown>;
      expect(row.purpose).toBe('talk-asr');
      expect(JSON.parse(String(row.meta)).turns).toBeUndefined();
    } finally { await h.close(); }
  });

  it('returns 502 speech_failed on upstream error and records safe error code', async () => {
    const h = await makeDictationApp({
      speech: () => ({
        id: 'qwen', model: 'qwen3-asr-flash',
        listen: async () => { throw new BadSpeechReply(3, 'speech_timeout'); },
      }),
    });
    try {
      const res = await h.app.inject({ method: 'POST', url: '/api/talk/transcribe', payload: { audio: wavBase64(1) } });
      expect(res.statusCode).toBe(502);
      expect(res.json().code).toBe('speech_failed');
      const row = h.db.prepare('SELECT ok, error FROM usage').get() as { ok: number; error: string };
      expect(row).toEqual({ ok: 0, error: 'speech_timeout' });
    } finally { await h.close(); }
  });
});
