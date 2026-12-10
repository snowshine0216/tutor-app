import { describe, it, expect } from 'vitest';
import { toNumber, speedLabel, pingText } from './form';

describe('settings form helpers', () => {
  it('toNumber parses trimmed numbers and rejects blanks/garbage', () => {
    expect(toNumber(' 7.25 ')).toBe(7.25);
    expect(toNumber('')).toBeNull();
    expect(toNumber('abc')).toBeNull();
  });
  it('speedLabel explains the Seeduplex speed scale', () => {
    expect(speedLabel(0)).toBe('0（正常）');
    expect(speedLabel(-10)).toBe('-10（慢一点）');
    expect(speedLabel(30)).toBe('30（快一点）');
  });
  it('pingText summarizes a test call', () => {
    expect(pingText({ ok: true, model: 'qwen3.8-flash', latencyMs: 1234, cost: 0.00001, currency: 'USD' }, 7.1)).toBe('✓ 1.2 s · $0.00001 · ¥0.0001');
  });
});
