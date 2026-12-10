import { describe, it, expect } from 'vitest';
import { DEFAULT_BRAIN, pickBrain } from './defaults';
import { loadConfig } from '../config';

describe('default brain per slot (SPEC D2/D3, parent decision 2026-12-10)', () => {
  it('grades with Qwen 3.8 Flash at low effort; practice uses DeepSeek Flash with thinking off', () => {
    expect(DEFAULT_BRAIN).toEqual({
      grading: { provider: 'qwen', effort: 'low' },
      practice: { provider: 'deepseek', effort: 'low' },
    });
  });
  it('builds the chosen provider with its effort', () => {
    const pick = pickBrain(loadConfig({ DASHSCOPE_API_KEY: 'k' }), DEFAULT_BRAIN.grading);
    expect(pick).toMatchObject({ provider: { id: 'qwen', model: 'qwen3.8-flash' }, effort: 'low' });
  });
  it('names the missing env var when the chosen model has no key', () => {
    expect(pickBrain(loadConfig({ DEEPSEEK_API_KEY: 'k' }), DEFAULT_BRAIN.grading)).toEqual({ missing: 'DASHSCOPE_API_KEY' });
  });
});
