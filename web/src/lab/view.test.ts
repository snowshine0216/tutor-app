import { describe, it, expect } from 'vitest';
import { toggleChoice, itemRows, fmtCost, fmtSec, sameChoice } from './view';

describe('toggleChoice', () => {
  it('adds a missing choice and removes a present one, without mutating', () => {
    const start = [{ provider: 'deepseek', effort: 'low' }] as const;
    const added = toggleChoice(start, { provider: 'qwen', effort: 'off' });
    expect(added).toEqual([{ provider: 'deepseek', effort: 'low' }, { provider: 'qwen', effort: 'off' }]);
    expect(toggleChoice(added, { provider: 'deepseek', effort: 'low' })).toEqual([{ provider: 'qwen', effort: 'off' }]);
    expect(start).toHaveLength(1);
  });
  it('sameChoice compares provider and effort', () => {
    expect(sameChoice({ provider: 'qwen', effort: 'low' }, { provider: 'qwen', effort: 'low' })).toBe(true);
    expect(sameChoice({ provider: 'qwen', effort: 'low' }, { provider: 'qwen', effort: 'off' })).toBe(false);
  });
});

describe('itemRows lines up items by number across columns', () => {
  it('fills gaps with null and numbers by position when n is missing; failed columns are all null', () => {
    const a = { ok: true, items: [{ n: 1, question: 'a' }, { n: 2, question: 'b' }] };
    const b = { ok: true, items: [{ question: 'a2' }] };
    const c = { ok: false };
    const rows = itemRows([a, b, c] as never);
    expect(rows.map((r) => r.n)).toEqual([1, 2]);
    expect(rows[0].cells.map((x) => x?.question ?? null)).toEqual(['a', 'a2', null]);
    expect(rows[1].cells.map((x) => x?.question ?? null)).toEqual(['b', null, null]);
  });
});

describe('formatting', () => {
  it('shows USD costs in both currencies', () => expect(fmtCost(0.0014, 'USD', 7.1)).toBe('$0.00140 · ¥0.0099'));
  it('shows CNY costs in both currencies', () => expect(fmtCost(0.71, 'CNY', 7.1)).toBe('¥0.7100 · $0.10000'));
  it('seconds with one decimal', () => expect(fmtSec(4234)).toBe('4.2 s'));
});
