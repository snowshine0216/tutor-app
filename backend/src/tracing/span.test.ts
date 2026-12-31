import { describe, it, expect } from 'vitest';
import { rowToSpan, traceIds, type StoredUsageRow } from './span';

const defaults = {
  id: 7, ts: Date.UTC(2026, 11, 25, 1, 2, 3), kind: 'brain' as const, provider: 'qwen', model: 'qwen3.8-flash',
  effort: 'low', purpose: 'grade', inputTokens: 1000, cachedInputTokens: 200, outputTokens: 300,
  reasoningTokens: 50, inputAudioTokens: 0, cachedAudioTokens: 0, outputAudioTokens: 0,
  cost: 0.002, currency: 'USD', latencyMs: 1500, ok: true, error: null, ref: 'ws-1',
  code: 'a'.repeat(40), meta: { prompt: 'P', reply: 'R', images: ['abc.jpg'] },
};

const baseRow = (over: Partial<StoredUsageRow> = {}): StoredUsageRow => ({ ...defaults, ...over });
const voiceTurns = [
  { who: 'child' as const, text: '这题怎么做？' },
  { who: 'tutor' as const, text: '先读题目。' },
  { who: 'child' as const, text: '8加5等于13' },
];

describe('tracing span mapping', () => {
  it('derives deterministic OTel hex ids from dbId and usage id without cross-db collisions', () => {
    const a1 = traceIds('db-one', 42);
    const b = traceIds('db-two', 42);
    expect(a1).toEqual(traceIds('db-one', 42));
    expect([a1.traceId, a1.spanId]).toEqual([expect.stringMatching(/^[a-f0-9]{32}$/), expect.stringMatching(/^[a-f0-9]{16}$/)]);
    expect([b.traceId === a1.traceId, b.spanId === a1.spanId]).toEqual([false, false]);
  });

  it('maps a brain call to one LLM root span with public photo links and no double-counted tokens', () => {
    const span = rowToSpan(baseRow(), 'db-1', { publicHost: 'tutor.example.com', host: '127.0.0.1', port: 8787 });
    expect(span).toMatchObject({
      name: 'grade', span_kind: 'LLM', status_code: 'OK', status_message: '',
      start_time: new Date(Date.UTC(2026, 11, 25, 1, 2, 1, 500)).toISOString(),
      end_time: new Date(Date.UTC(2026, 11, 25, 1, 2, 3)).toISOString(),
    });
    expect(span.attributes).toMatchObject({
      'input.value': 'P', 'output.value': 'R', 'llm.model_name': 'qwen3.8-flash', 'llm.provider': 'qwen',
      'llm.token_count.prompt': 1000, 'llm.token_count.completion': 300, 'llm.token_count.total': 1300, 'session.id': 'ws-1',
      metadata: { usageId: 7, effort: 'low', cost: 0.002, currency: 'USD', code: 'a'.repeat(40), photos: ['https://tutor.example.com/api/trace/image/abc.jpg'] },
    });
  });

  it('uses local photo link when TUTOR_PUBLIC_HOST is unset and marks failed calls ERROR', () => {
    const span = rowToSpan(baseRow({ ok: false, error: 'boom', ref: null, code: null }), 'db-1', { host: '0.0.0.0', port: 8787 });
    expect([span.status_code, span.status_message]).toEqual(['ERROR', 'boom']);
    expect(span.attributes).not.toHaveProperty('session.id');
    expect(span.attributes.metadata).toMatchObject({ code: 'dev', photos: ['http://127.0.0.1:8787/api/trace/image/abc.jpg'] });
  });

  it('VOICE: separates child input and tutor output, keeps ordered turns, sums voice tokens', () => {
    const r = baseRow({
      kind: 'voice', provider: 'doubao', model: 'seeduplex-1', purpose: 'voice',
      inputTokens: 10, cachedInputTokens: 5, inputAudioTokens: 20, cachedAudioTokens: 3,
      outputTokens: 7, outputAudioTokens: 30, meta: { turns: voiceTurns },
    });
    const span = rowToSpan(r, 'db-1', { host: '127.0.0.1', port: 8787 });
    expect(span.attributes['input.value']).toBe('这题怎么做？\n8加5等于13');
    expect(span.attributes['output.value']).toBe('先读题目。');
    expect(span.attributes['llm.token_count.prompt']).toBe(38);
    expect(span.attributes['llm.token_count.completion']).toBe(37);
    expect(span.attributes['llm.token_count.total']).toBe(75);
    expect(span.attributes.metadata.turns).toEqual(voiceTurns);
  });

  it('includes metadata.worksheetId only when meta.worksheetId is a non-empty string', () => {
    const withWs = rowToSpan(baseRow({ meta: { prompt: 'P', reply: 'R', worksheetId: 'ws-42' } }), 'db-1', { host: '127.0.0.1', port: 8787 });
    const emptyWs = rowToSpan(baseRow({ meta: { prompt: 'P', reply: 'R', worksheetId: '' } }), 'db-1', { host: '127.0.0.1', port: 8787 });
    const noWs = rowToSpan(baseRow({ meta: { prompt: 'P', reply: 'R' } }), 'db-1', { host: '127.0.0.1', port: 8787 });
    expect(withWs.attributes.metadata.worksheetId).toBe('ws-42');
    expect(emptyWs.attributes.metadata).not.toHaveProperty('worksheetId');
    expect(noWs.attributes.metadata).not.toHaveProperty('worksheetId');
  });
});
