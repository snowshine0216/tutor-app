import { describe, it, expect } from 'vitest';
import { makeProvider, BRAIN_MODELS } from './registry';
import { loadConfig } from '../config';
import { QWEN } from './providers/qwen';

describe('brain registry', () => {
  it('lists DeepSeek Flash first (the default) and Qwen 3.8 Flash', () => {
    expect(BRAIN_MODELS.map((m) => m.model)).toEqual(['deepseek-flash', 'qwen3.8-flash']);
  });
  it('Qwen defaults to the Beijing endpoint (the parent key is China mainland)', () => {
    expect(QWEN.baseURL).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1');
  });
  it('returns null when the key is missing', () => {
    expect(makeProvider('qwen', loadConfig({}))).toBeNull();
  });
  it('builds a provider when the key is present', () => {
    expect(makeProvider('deepseek', loadConfig({ DEEPSEEK_API_KEY: 'k' }))).toMatchObject({ id: 'deepseek', model: 'deepseek-flash' });
  });
});
