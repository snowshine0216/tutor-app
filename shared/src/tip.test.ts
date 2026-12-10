import { describe, it, expect } from 'vitest';
import { exampleTrue, cleanTip } from './tip';

describe('exampleTrue (worked examples on the printed tip)', () => {
  it('every equation in the line must be true', () => {
    expect(exampleTrue('9 + 4 → 9 + 1 = 10，10 + 3 = 13')).toBe(true);
    expect(exampleTrue('9 + 4 = 12')).toBe(false);
    expect(exampleTrue('8 + 7 = 15，15 - 6 = 8')).toBe(false);
  });
  it('lines without a checkable equation pass (words, English)', () => {
    expect(exampleTrue('先凑十，再加剩下的')).toBe(true);
    expect(exampleTrue('red apple → 红苹果')).toBe(true);
  });
  it('understands × ÷ and full-width =', () => {
    expect(exampleTrue('3 × 4 ＝ 12，12 ÷ 2 = 6')).toBe(true);
  });
});

describe('cleanTip', () => {
  it('keeps a good tip, drops false examples, trims and caps lengths', () => {
    const t = cleanTip({ zh: ' 凑十法：先凑成 10 ', examples: ['9 + 4 → 9 + 1 = 10，10 + 3 = 13', '8 + 5 = 12', ''], mistake: '9 + 4 = 12 忘了加 3' });
    expect(t).toEqual({ zh: '凑十法：先凑成 10', examples: ['9 + 4 → 9 + 1 = 10，10 + 3 = 13'], mistake: '9 + 4 = 12 忘了加 3' });
  });
  it('no tip text → no tip', () => {
    expect(cleanTip({ zh: '', examples: ['1 + 1 = 2'] })).toBeNull();
    expect(cleanTip(undefined)).toBeNull();
    expect(cleanTip('nonsense')).toBeNull();
  });
  it('at most 2 examples, mistake optional', () => {
    const t = cleanTip({ zh: '数一数', examples: ['1 + 1 = 2', '2 + 2 = 4', '3 + 3 = 6'] });
    expect(t).toEqual({ zh: '数一数', examples: ['1 + 1 = 2', '2 + 2 = 4'], mistake: '' });
  });
});
