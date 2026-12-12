import { describe, expect, it } from 'vitest';
import { parseJudgeArgs } from './judge-args';

describe('parseJudgeArgs: eval:labels / eval:judge arguments (T53b)', () => {
  it('defaults to a free replay with a ¥1 budget', () => {
    expect(parseJudgeArgs(['judge'])).toEqual({ cmd: 'judge', mode: 'replay', budgetCny: 1 });
    expect(parseJudgeArgs(['judge', '--mode', 'live', '--budget', '0.5', '--from', 'r.json'])).toEqual({ cmd: 'judge', mode: 'live', budgetCny: 0.5, from: 'r.json' });
  });

  it('P3 review #7: a typo in --mode is refused, not taken as live', () => {
    expect(() => parseJudgeArgs(['judge', '--mode', 'replya'])).toThrow(/--mode must be one of replay, live/);
  });

  it('P3 review #7: a budget that is not a positive number is refused', () => {
    expect(() => parseJudgeArgs(['judge', '--budget', '1O'])).toThrow(/--budget is not valid: 1O/);
    expect(() => parseJudgeArgs(['judge', '--budget', '0'])).toThrow(/--budget is not valid/);
  });

  it('knows only labels and judge', () => {
    expect(() => parseJudgeArgs(['grade'])).toThrow(/labels or judge/);
  });
});
