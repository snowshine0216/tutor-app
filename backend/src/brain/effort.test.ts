import { describe, it, expect } from 'vitest';
import { deepseekEffort, qwenEffort } from './effort';

describe('deepseekEffort (SPEC D3)', () => {
  it.each([
    ['off', { thinking: { type: 'disabled' } }],
    ['low', { thinking: { type: 'enabled' }, reasoning_effort: 'low' }],
    ['medium', { thinking: { type: 'enabled' }, reasoning_effort: 'high' }],
    ['high', { thinking: { type: 'enabled' }, reasoning_effort: 'max' }],
  ] as const)('%s', (level, body) => expect(deepseekEffort(level)).toEqual(body));
});

describe('qwenEffort (SPEC D3)', () => {
  it.each([
    ['off', { enable_thinking: false }],
    ['low', { enable_thinking: true, thinking_budget: 1024 }],
    ['medium', { enable_thinking: true, thinking_budget: 4096 }],
    ['high', { enable_thinking: true, thinking_budget: 16384 }],
  ] as const)('%s', (level, body) => expect(qwenEffort(level)).toEqual(body));
});
