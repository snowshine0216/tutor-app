// One effort control for the parent, mapped to each provider's own parameters (SPEC D3).
import type { Effort } from './types';

const DEEPSEEK_LEVEL = { low: 'low', medium: 'high', high: 'max' } as const;
const QWEN_BUDGET = { low: 1024, medium: 4096, high: 16384 } as const;

export const deepseekEffort = (e: Effort) =>
  e === 'off'
    ? { thinking: { type: 'disabled' as const } }
    : { thinking: { type: 'enabled' as const }, reasoning_effort: DEEPSEEK_LEVEL[e] };

export const qwenEffort = (e: Effort) =>
  e === 'off' ? { enable_thinking: false } : { enable_thinking: true, thinking_budget: QWEN_BUDGET[e] };
