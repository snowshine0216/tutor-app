import { readPrompt } from '../../../../backend/src/brain/reading';
import { QWEN } from '../../../../backend/src/brain/providers/qwen';
import { DEEPSEEK } from '../../../../backend/src/brain/providers/deepseek';
import { DEFAULT_BRAIN } from '../../../../backend/src/brain/defaults';
import { estimateCny } from '../budget';
import type { LoadedLongPageCases } from './types';

export { liveRefusal, understandSpend as longPageSpend } from '../understand/spend';

const TOKENS_PER_CHAR = 0.6;
const TOKENS_PER_QUESTION = 270;
const IMAGE_TOKENS = 1200;

const thinkingFor = (model: string) => {
  const cfg = [DEEPSEEK, QWEN].find((entry) => entry.model === model);
  return cfg ? cfg.thinkingBudget(DEFAULT_BRAIN.grading.effort) : 0;
};

export const estimateLongPageCny = (loaded: LoadedLongPageCases, model: string, fx: number, at: Date) => {
  const calls = loaded.sheets.length;
  const promptIn = Math.ceil(readPrompt('').length * TOKENS_PER_CHAR) + 60;
  const inputTokens = calls * (promptIn + IMAGE_TOKENS);
  const thinking = calls * thinkingFor(model);
  const outputTokens = loaded.cases.length * TOKENS_PER_QUESTION + thinking;
  const cny = estimateCny([{ model, calls: 1 }], { fx, at }, { inputTokens, cachedInputTokens: 0, outputTokens });
  return { model, calls, questions: loaded.cases.length, inputTokens, outputTokens, cny };
};
