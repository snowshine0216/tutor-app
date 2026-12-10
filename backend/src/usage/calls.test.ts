import { describe, it, expect } from 'vitest';
import { openDb } from '../store/db';
import { recordUsage, type UsageRow } from './ledger';
import { callFacets, callsWhere, dayStart, listCalls } from './calls';

const at = (d: number, h = 9) => new Date(2026, 11, d, h).getTime();
const row = (p: Partial<UsageRow>): UsageRow => ({
  ts: at(10), kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash', purpose: 'grade', cost: 0.001, currency: 'CNY', ok: true, ...p,
});
const seed = () => {
  const db = openDb(':memory:');
  [
    row({ ts: at(8) }), row({ ts: at(9), purpose: 'explain', model: 'deepseek-flash', provider: 'deepseek' }),
    row({ ts: at(10), ok: false, error: 'boom' }), row({ ts: at(10, 23), kind: 'voice', provider: 'doubao', model: 'seeduplex', purpose: 'voice', inputAudioTokens: 50, outputAudioTokens: 70 }),
    row({ ts: at(11), purpose: 'practice', model: 'deepseek-flash', provider: 'deepseek', meta: { prompt: 'p', images: ['a.jpg'] } }),
  ].forEach((r) => recordUsage(db, r));
  return db;
};

describe('callsWhere (pure)', () => {
  it('builds the clause and parameters from the filters it is given', () => {
    expect(callsWhere({})).toEqual({ sql: '', params: [] });
    const w = callsWhere({ from: '2026-12-09', to: '2026-12-10', purpose: 'grade', model: 'm', kind: 'brain', ok: false });
    expect(w.sql).toBe('WHERE ts >= ? AND ts < ? AND purpose = ? AND model = ? AND kind = ? AND ok = ?');
    expect(w.params).toEqual([dayStart('2026-12-09'), dayStart('2026-12-11'), 'grade', 'm', 'brain', 0]);
  });
  it('dayStart is local midnight', () => expect(dayStart('2026-12-10')).toBe(new Date(2026, 11, 10).getTime()));
});

describe('listCalls', () => {
  it('pages newest first with the total', () => {
    const p1 = listCalls(seed(), {}, { page: 1, size: 2 });
    expect(p1.total).toBe(5);
    expect(p1.rows.map((r) => r.purpose)).toEqual(['practice', 'voice']);
    const p3 = listCalls(seed(), {}, { page: 3, size: 2 });
    expect(p3.rows.map((r) => r.ts)).toEqual([at(8)]);
    expect(listCalls(seed(), {}, { page: 9, size: 2 }).rows).toEqual([]);
  });
  it('filters by date range (to is inclusive), purpose, model, kind and failures', () => {
    const db = seed();
    expect(listCalls(db, { from: '2026-12-10', to: '2026-12-10' }, { page: 1, size: 20 }).total).toBe(2);
    expect(listCalls(db, { purpose: 'explain' }, { page: 1, size: 20 }).rows[0].model).toBe('deepseek-flash');
    expect(listCalls(db, { model: 'deepseek-flash' }, { page: 1, size: 20 }).total).toBe(2);
    expect(listCalls(db, { kind: 'voice' }, { page: 1, size: 20 }).rows[0]).toMatchObject({ inputAudioTokens: 50, outputAudioTokens: 70 });
    expect(listCalls(db, { ok: false }, { page: 1, size: 20 }).rows[0]).toMatchObject({ ok: false, error: 'boom' });
    expect(listCalls(db, { from: '2026-12-11', purpose: 'grade' }, { page: 1, size: 20 }).total).toBe(0);
  });
  it('rows carry what both lists show, but never the stored prompt or reply', () => {
    const r = listCalls(seed(), { purpose: 'practice' }, { page: 1, size: 20 }).rows[0];
    expect(r).toMatchObject({ hasPrompt: true, imageCount: 1, cost: 0.001, currency: 'CNY' });
    expect(r).not.toHaveProperty('prompt');
    expect(r).not.toHaveProperty('meta');
  });
});

describe('callFacets', () => {
  it('lists the models and purposes that exist, sorted', () => {
    expect(callFacets(seed())).toEqual({ models: ['deepseek-flash', 'qwen3.8-flash', 'seeduplex'], purposes: ['explain', 'grade', 'practice', 'voice'] });
  });
});
