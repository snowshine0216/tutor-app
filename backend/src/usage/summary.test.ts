import { describe, it, expect } from 'vitest';
import { openDb } from '../store/db';
import { recordUsage, type UsageRow } from './ledger';
import { periodStart, usageSummary } from './summary';

const local = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime();

describe('periodStart (local time)', () => {
  const now = new Date(2026, 11, 10, 15, 30);
  it('today = local midnight', () => expect(periodStart('today', now)).toBe(local(2026, 12, 10)));
  it('7d = midnight six days ago (7 calendar days incl. today)', () => expect(periodStart('7d', now)).toBe(local(2026, 12, 4)));
  it('month = the 1st of this month', () => expect(periodStart('month', now)).toBe(local(2026, 12, 1)));
});

const row = (p: Partial<UsageRow>): UsageRow => ({
  ts: local(2026, 12, 10, 9), kind: 'brain', provider: 'deepseek', model: 'deepseek-flash', purpose: 'grade',
  cost: 0.001, currency: 'USD', ok: true, ...p,
});

describe('usageSummary', () => {
  const seed = () => {
    const db = openDb(':memory:');
    [
      row({ ref: 'w1', cost: 0.002 }), row({ ref: 'w1', purpose: 'regrade', cost: 0.001 }), row({ ref: 'w2', cost: 0.003, model: 'qwen3.8-flash', provider: 'qwen' }),
      row({ purpose: 'practice', cost: 0.0005 }),
      row({ kind: 'voice', provider: 'doubao', model: 'seeduplex', purpose: 'voice', cost: 0.71, currency: 'CNY' }),
      row({ purpose: 'lab', cost: 0.004 }), row({ purpose: 'ping', cost: 0.00001 }),
      row({ ts: local(2026, 11, 30, 9), cost: 5 }), // last month: outside every window
      row({ ts: local(2026, 12, 2, 9), cost: 0.01 }), // this month but not today/7d
    ].forEach((r) => recordUsage(db, r));
    return db;
  };
  const now = new Date(2026, 11, 10, 15);

  it('child totals equal the sum of non-lab rows in the window, in both currencies', () => {
    const s = usageSummary(seed(), { period: 'today', now, fx: 7.1, budgetCny: 0 });
    const usd = 0.002 + 0.001 + 0.003 + 0.0005 + 0.71 / 7.1;
    expect(s.child.calls).toBe(5);
    expect(s.child.usd).toBeCloseTo(usd, 10);
    expect(s.child.cny).toBeCloseTo(usd * 7.1, 10);
    expect(s.lab.calls).toBe(2);
    expect(s.lab.usd).toBeCloseTo(0.00401, 10);
  });
  it('a trace replay is parent spend, not the child\'s', () => {
    const db = seed();
    recordUsage(db, row({ purpose: 'replay', cost: 0.002 }));
    const s = usageSummary(db, { period: 'today', now, fx: 7.1, budgetCny: 0 });
    expect([s.child.calls, s.lab.calls]).toEqual([5, 3]);
  });
  it('breaks the child spend down by model, purpose and day, and averages cost per worksheet', () => {
    const s = usageSummary(seed(), { period: 'today', now, fx: 7.1, budgetCny: 0 });
    expect(s.byPurpose.map((p) => p.key).sort()).toEqual(['grade', 'practice', 'regrade', 'voice']);
    expect(s.byModel.find((m) => m.key === 'qwen3.8-flash')?.usd).toBeCloseTo(0.003, 10);
    expect(s.byDay).toHaveLength(1);
    expect(s.perWorksheet).toMatchObject({ worksheets: 2 });
    expect(s.perWorksheet.usd).toBeCloseTo(0.003, 10); // (0.003 + 0.003) / 2
  });
  it('the explanations of a sheet count toward its cost (D27)', () => {
    const db = seed();
    recordUsage(db, row({ ref: 'w2', purpose: 'explain', cost: 0.002 }));
    const s = usageSummary(db, { period: 'today', now, fx: 7.1, budgetCny: 0 });
    expect(s.perWorksheet).toMatchObject({ worksheets: 2 });
    expect(s.perWorksheet.usd).toBeCloseTo(0.004, 10); // (0.003 + 0.005) / 2
  });
  it('a sheet with explanations but no grading call in the window (cached re-check) is not counted as a worksheet (review)', { meta: { guards: ['R12.1'] } }, () => {
    const db = seed();
    recordUsage(db, row({ ref: 'w-old', purpose: 'explain', cost: 0.0001 }));
    expect(usageSummary(db, { period: 'today', now, fx: 7.1, budgetCny: 0 }).perWorksheet).toMatchObject({ worksheets: 2 });
  });
  it('counts the note pick of an explanation in the cost of its worksheet (F08)', () => {
    const db = seed();
    recordUsage(db, row({ ref: 'w2', purpose: 'note-pick', cost: 0.002 }));
    expect(usageSummary(db, { period: 'today', now, fx: 7.1, budgetCny: 0 }).perWorksheet.usd).toBeCloseTo(0.004, 10);
  });
  it('the window follows the period', () => {
    const db = seed();
    expect(usageSummary(db, { period: '7d', now, fx: 7.1, budgetCny: 0 }).child.calls).toBe(5);
    expect(usageSummary(db, { period: 'month', now, fx: 7.1, budgetCny: 0 }).child.calls).toBe(6);
  });
  it('budget: off at 0; otherwise flags when this month (all purposes) exceeds it', () => {
    const db = seed();
    expect(usageSummary(db, { period: 'today', now, fx: 7.1, budgetCny: 0 }).budget).toEqual({ limitCny: 0, monthCny: expect.any(Number), over: false });
    expect(usageSummary(db, { period: 'today', now, fx: 7.1, budgetCny: 0.5 }).budget.over).toBe(true);
    expect(usageSummary(db, { period: 'today', now, fx: 7.1, budgetCny: 100 }).budget.over).toBe(false);
  });
  it('includes dictation and dictation-fix rows in child totals and purpose breakdown', () => {
    const db = seed();
    recordUsage(db, row({ kind: 'voice', provider: 'qwen', model: 'qwen3-asr-flash', purpose: 'dictation', cost: 0.00936, currency: 'CNY' }));
    recordUsage(db, row({ kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash', purpose: 'dictation-fix', cost: 0.00014, currency: 'CNY' }));
    const s = usageSummary(db, { period: 'today', now, fx: 7.1, budgetCny: 0 });
    const baseCny = usageSummary(seed(), { period: 'today', now, fx: 7.1, budgetCny: 0 }).child.cny;
    expect(s.child.calls).toBe(7);
    expect(s.child.cny - baseCny).toBeCloseTo(0.0095, 8);
    expect(s.byPurpose.find((p) => p.key === 'dictation')?.cny).toBeCloseTo(0.00936, 8);
    expect(s.byPurpose.find((p) => p.key === 'dictation-fix')?.cny).toBeCloseTo(0.00014, 8);
  });
});
