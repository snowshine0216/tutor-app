import { describe, it, expect } from 'vitest';
import { openDb } from '../store/db';
import { recordUsage, type UsageRow } from '../usage/ledger';
import { listTraces, getTrace, clearTraceText } from './repo';

const row = (p: Partial<UsageRow>): UsageRow => ({
  ts: 1000, kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash', effort: 'low', purpose: 'grade',
  inputTokens: 900, outputTokens: 300, cost: 0.001, currency: 'USD', ok: true, latencyMs: 2000, ref: 'w1',
  meta: { prompt: 'P', reply: 'R', images: ['a.jpg'] }, ...p,
});

describe('trace repo', () => {
  it('lists newest first with a short summary, no prompt/reply bodies', () => {
    const db = openDb(':memory:');
    recordUsage(db, row({ ts: 1 })); recordUsage(db, row({ ts: 2, purpose: 'practice', meta: { prompt: 'Q', reply: 'S' } }));
    const list = listTraces(db, { limit: 10 });
    expect(list.map((x) => x.purpose)).toEqual(['practice', 'grade']);
    expect(list[1]).toMatchObject({ model: 'qwen3.8-flash', inputTokens: 900, outputTokens: 300, latencyMs: 2000, ok: true, hasPrompt: true, imageCount: 1 });
    expect(list[1]).not.toHaveProperty('meta');
  });
  it('pages with before=<id>', () => {
    const db = openDb(':memory:');
    [1, 2, 3].forEach((ts) => recordUsage(db, row({ ts })));
    const [first] = listTraces(db, { limit: 1 });
    expect(listTraces(db, { limit: 5, before: first.id }).map((x) => x.ts)).toEqual([2, 1]);
  });
  it('gets one call in full', () => {
    const db = openDb(':memory:');
    recordUsage(db, row({}));
    const [x] = listTraces(db, { limit: 1 });
    expect(getTrace(db, x.id)).toMatchObject({ id: x.id, prompt: 'P', reply: 'R', images: ['a.jpg'], effort: 'low', provider: 'qwen' });
    expect(getTrace(db, 999)).toBeNull();
  });
  it('clearing removes prompts, replies and photo names but keeps the cost history', () => {
    const db = openDb(':memory:');
    recordUsage(db, row({}));
    expect(clearTraceText(db)).toBe(1);
    const [x] = listTraces(db, { limit: 1 });
    expect(x).toMatchObject({ cost: 0.001, hasPrompt: false, imageCount: 0 });
  });
});
