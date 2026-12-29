import { describe, it, expect } from 'vitest';
import { isDeepseekPeak, brainCost, voiceCost, speechCost, toBoth } from './cost';

const utc = (s: string) => new Date(`${s}Z`);

describe('isDeepseekPeak (Mon–Fri 01:00–04:00 and 06:00–10:00 UTC)', () => {
  it.each([
    ['2026-12-07T00:59:59', false], ['2026-12-07T01:00:00', true], ['2026-12-07T03:59:59', true],
    ['2026-12-07T04:00:00', false], ['2026-12-07T05:59:59', false], ['2026-12-07T06:00:00', true],
    ['2026-12-07T09:59:59', true], ['2026-12-07T10:00:00', false], ['2026-12-11T02:00:00', true],
    ['2026-12-12T02:00:00', false], ['2026-12-13T07:00:00', false],
  ])('%s → %s', (t, peak) => expect(isDeepseekPeak(utc(t))).toBe(peak));
});

describe('brainCost', () => {
  const usage = { inputTokens: 2_000_000, cachedInputTokens: 1_000_000, outputTokens: 1_000_000 };
  it('DeepSeek off-peak: 1M miss × 0.15 + 1M hit × 0.003 + 1M out × 0.60', () => {
    expect(brainCost('deepseek-flash', usage, utc('2026-12-12T02:00:00'))).toEqual({ cost: 0.753, currency: 'USD' });
  });
  it('DeepSeek peak doubles every rate', () => {
    expect(brainCost('deepseek-flash', usage, utc('2026-12-07T02:00:00'))).toEqual({ cost: 1.506, currency: 'USD' });
  });
  it('a realistic worksheet call: 1,800 in / 600 out off-peak', () => {
    const c = brainCost('deepseek-flash', { inputTokens: 1800, cachedInputTokens: 0, outputTokens: 600 }, utc('2026-12-12T02:00:00'));
    expect(c.cost).toBeCloseTo(0.00063, 8);
  });
  it('Qwen (Bailian console, Beijing): ¥0.8 in / ¥0.1 cached in / ¥2.7 out per 1M', () => {
    const c = brainCost('qwen3.8-flash', usage, utc('2026-12-07T02:00:00'));
    expect(c.currency).toBe('CNY');
    expect(c.cost).toBeCloseTo(3.6, 9);
  });
  it('unknown model costs nothing but is flagged', () => {
    expect(brainCost('mystery', usage, new Date())).toEqual({ cost: 0, currency: 'USD', unpriced: true });
  });
});

describe('voiceCost (¥ per token from the parent console, 2026-12-10)', () => {
  it('spike turn 1 = ¥0.10044', () => {
    const c = voiceCost({ inputText: 2648, inputAudio: 80, cachedText: 0, cachedAudio: 0, outputText: 72, outputAudio: 206 });
    expect(c.currency).toBe('CNY');
    expect(c.cost).toBeCloseTo(0.10044, 6);
  });
  it('spike turn 2 = ¥0.15592', () => {
    const c = voiceCost({ inputText: 218, inputAudio: 268, cachedText: 2560, cachedAudio: 0, outputText: 140, outputAudio: 361 });
    expect(c.cost).toBeCloseTo(0.15592, 6);
  });
});

describe('speechCost (¥ per second from Bailian console, 2026-12-28)', () => {
  it('prices 36 s of qwen3-asr-flash at 0.00936 CNY', () => {
    const c = speechCost('qwen3-asr-flash', 36);
    expect(c.currency).toBe('CNY');
    expect(c.unpriced).toBeUndefined();
    expect(c.cost).toBeCloseTo(0.00936, 9);
  });
  it('flags missing or invalid seconds as unpriced instead of 0', () => {
    expect(speechCost('qwen3-asr-flash', undefined)).toEqual({ cost: 0, currency: 'CNY', unpriced: true });
    expect(speechCost('qwen3-asr-flash', Number.NaN)).toEqual({ cost: 0, currency: 'CNY', unpriced: true });
    expect(speechCost('qwen3-asr-flash', -1)).toEqual({ cost: 0, currency: 'CNY', unpriced: true });
    expect(speechCost('qwen3-asr-flash', Number.POSITIVE_INFINITY)).toEqual({ cost: 0, currency: 'CNY', unpriced: true });
  });
  it('flags unknown speech model as unpriced', () => {
    expect(speechCost('mystery-asr', 10)).toEqual({ cost: 0, currency: 'CNY', unpriced: true });
  });
});

describe('toBoth', () => {
  it('converts USD to CNY with the FX rate', () => expect(toBoth(1, 'USD', 7.1)).toEqual({ usd: 1, cny: 7.1 }));
  it('converts CNY to USD', () => expect(toBoth(7.1, 'CNY', 7.1)).toEqual({ usd: 1, cny: 7.1 }));
});
