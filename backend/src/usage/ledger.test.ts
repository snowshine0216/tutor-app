import { describe, it, expect } from 'vitest';
import { openDb } from '../store/db';
import { recordUsage, costTotals, costsBy, recentUsage, type UsageRow } from './ledger';

const row = (over: Partial<UsageRow>): UsageRow => ({
  ts: Date.UTC(2026, 11, 10, 3), kind: 'brain', provider: 'deepseek', model: 'deepseek-flash', purpose: 'grade',
  cost: 0.001, currency: 'USD', ok: true, ...over,
});

describe('usage ledger', () => {
  it('totals mix currencies via the FX rate and equal the row sum', () => {
    const db = openDb(':memory:');
    recordUsage(db, row({ cost: 0.01 }));
    recordUsage(db, row({ cost: 0.02, purpose: 'lab' }));
    recordUsage(db, row({ kind: 'voice', provider: 'doubao', model: 'seeduplex', purpose: 'voice', cost: 0.71, currency: 'CNY' }));
    const t = costTotals(db, { since: 0, fx: 7.1 });
    expect(t.calls).toBe(3);
    expect(t.usd).toBeCloseTo(0.13, 10);
    expect(t.cny).toBeCloseTo(0.923, 10);
  });
  it('excludes rows before "since"', () => {
    const db = openDb(':memory:');
    recordUsage(db, row({ ts: 1000, cost: 5 }));
    recordUsage(db, row({ ts: 3000, cost: 1 }));
    expect(costTotals(db, { since: 2000, fx: 7 }).usd).toBe(1);
  });
  it('groups by purpose, biggest first', () => {
    const db = openDb(':memory:');
    recordUsage(db, row({ purpose: 'grade', cost: 0.01 }));
    recordUsage(db, row({ purpose: 'grade', cost: 0.01 }));
    recordUsage(db, row({ purpose: 'lab', cost: 0.05 }));
    expect(costsBy(db, 'purpose', { since: 0, fx: 7 }).map((g) => [g.key, g.calls])).toEqual([['lab', 1], ['grade', 2]]);
  });
  it('stores token counts and returns recent rows newest first', () => {
    const db = openDb(':memory:');
    recordUsage(db, row({ ts: 1, inputTokens: 100, outputTokens: 20 }));
    recordUsage(db, row({ ts: 2, inputTokens: 300, outputTokens: 40, effort: 'low', latencyMs: 900 }));
    const [latest] = recentUsage(db, 10);
    expect(latest).toMatchObject({ ts: 2, inputTokens: 300, outputTokens: 40, effort: 'low', latencyMs: 900, ok: true });
  });
});
