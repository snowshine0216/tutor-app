import { deepseekEffort } from '../effort';
import type { CompatConfig } from './openai-compatible';

const BUDGET = { off: 0, low: 8192, medium: 16384, high: 32768 } as const;

// Docs checked 2026-12-10: api-docs.deepseek.com guides/vision, guides/json_mode, guides/thinking_mode.
export const DEEPSEEK: CompatConfig = {
  id: 'deepseek',
  model: 'deepseek-flash',
  baseURL: 'https://api.deepseek.com',
  effortBody: deepseekEffort,
  thinkingBudget: (e) => BUDGET[e],
};
