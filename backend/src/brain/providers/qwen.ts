import { qwenEffort } from '../effort';
import type { CompatConfig } from './openai-compatible';

const BUDGET = { off: 0, low: 1024, medium: 4096, high: 16384 } as const;

// Docs checked 2026-12-10: Model Studio vision, deep-thinking, compatibility-of-openai-with-dashscope.
// The legacy intl domain "remains usable"; set DASHSCOPE_BASE_URL to the workspace domain
// https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1 if it stops working.
export const QWEN_DEFAULT_BASE_URL = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1';

export const QWEN: CompatConfig = {
  id: 'qwen',
  model: 'qwen3.8-flash',
  baseURL: QWEN_DEFAULT_BASE_URL,
  effortBody: qwenEffort,
  thinkingBudget: (e) => BUDGET[e],
};
