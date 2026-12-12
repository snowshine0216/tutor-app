import { describe, expect, it } from 'vitest';
import { estimateCny, liveRefusal } from './budget';

const AT = new Date('2026-12-11T12:00:00Z');

describe('estimateCny: the expected cost of a live grading run, shown before it starts', () => {
  it('prices every call at the generous per-sheet guess, in ¥', () => {
    const one = estimateCny([{ model: 'qwen3.8-flash', calls: 1 }], { fx: 7.1, at: AT });
    expect(one).toBeGreaterThan(0);
    expect(estimateCny([{ model: 'qwen3.8-flash', calls: 30 }], { fx: 7.1, at: AT })).toBeCloseTo(one * 30, 10);
  });

  it('converts a dollar-priced model at the exchange rate', () => {
    const usd = estimateCny([{ model: 'deepseek-flash', calls: 10 }], { fx: 7.1, at: AT });
    expect(estimateCny([{ model: 'deepseek-flash', calls: 10 }], { fx: 14.2, at: AT })).toBeCloseTo(usd * 2, 10);
  });

  it('an unpriced model cannot be estimated, so it cannot run live', () => {
    expect(() => estimateCny([{ model: 'mystery-1', calls: 1 }], { fx: 7.1, at: AT })).toThrow(/no price for mystery-1/);
  });
});

describe('liveRefusal: a live run starts only with ALLOW_SPEND=1 on the command line and an estimate within budget', () => {
  const ok = { env: { ALLOW_SPEND: '1' }, envFileText: '', estimateCny: 1.2, budgetCny: 5 };

  it('allows a run within budget', () => expect(liveRefusal(ok)).toBeNull());
  it('refuses without ALLOW_SPEND', () => expect(liveRefusal({ ...ok, env: {} })).toMatch(/ALLOW_SPEND=1/));
  it('refuses a standing ALLOW_SPEND in .env', () => expect(liveRefusal({ ...ok, envFileText: 'ALLOW_SPEND=1\n' })).toMatch(/in \.env/));
  it('P3 review #7: refuses a budget that is not a positive number (NaN would never stop a run)', () => {
    expect(liveRefusal({ ...ok, budgetCny: Number.NaN })).toMatch(/budget/);
    expect(liveRefusal({ ...ok, budgetCny: 0 })).toMatch(/budget/);
  });
  it('refuses an estimate over the budget', () =>
    expect(liveRefusal({ ...ok, estimateCny: 6.5 })).toMatch(/estimated ¥6\.50 is over the budget of ¥5/));
});
