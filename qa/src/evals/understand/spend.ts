import { readPrompt } from '../../../../backend/src/brain/reading';
import { DEEPSEEK } from '../../../../backend/src/brain/providers/deepseek';
import { QWEN } from '../../../../backend/src/brain/providers/qwen';
import { buildBody } from '../../../../backend/src/brain/providers/openai-compatible';
import type { BrainProvider, CompleteRequest } from '../../../../backend/src/brain/types';
import { brainCost, toBoth } from '../../../../backend/src/usage/cost';
import { estimateCny } from '../budget';
import { teachSpend } from '../teach/spend';
import type { LoadedUnderstandCases } from './types';

export { liveRefusal } from '../budget';

const TOKENS_PER_CHAR = 0.6;
const PHOTO_OUT = 2500;
const TALK_OUT = 80;
const COMPARE_PER_TALK = 4;
const EXPLAIN_PER_TALK = 1;

const promptTokens = (text: string) => Math.ceil(text.length * TOKENS_PER_CHAR) + 60;

const requestUsage = (model: string, req: CompleteRequest) => {
  const config = [DEEPSEEK, QWEN].find((entry) => entry.model === model);
  if (!config) throw new Error(`No maximum request size for ${model}`);
  return { inputTokens: Buffer.byteLength(req.prompt) + 100, cachedInputTokens: 0, outputTokens: buildBody(config, req).max_tokens };
};

const withUsage = (provider: BrainProvider): BrainProvider => ({
  ...provider,
  complete: async (req) => {
    const result = await provider.complete(req);
    return result.usage ? result : { ...result, usage: requestUsage(provider.model, req) };
  },
});

export const understandSpend = (provider: BrainProvider, cap: number, fx: number, now: () => Date) =>
  teachSpend(withUsage(provider), cap, fx, now);

export const estimateUnderstandCny = (loaded: LoadedUnderstandCases, model: string, fx: number, at: Date) => {
  const photoCalls = loaded.sheets.length;
  const talkCalls = loaded.cases.length * (COMPARE_PER_TALK + EXPLAIN_PER_TALK);
  const photoInput = photoCalls * (promptTokens(readPrompt('')) + 800);
  const talkInput = talkCalls * 220;
  const photoCny = estimateCny([{ model, calls: 1 }], { fx, at }, { inputTokens: photoInput, cachedInputTokens: 0, outputTokens: photoCalls * PHOTO_OUT });
  const talkCny = estimateCny([{ model, calls: 1 }], { fx, at }, { inputTokens: talkInput, cachedInputTokens: 0, outputTokens: talkCalls * TALK_OUT });
  return { model, photoCalls, talkCalls, photoInput, talkInput, cny: photoCny + talkCny };
};

export const worstCaseCny = (model: string, req: CompleteRequest, fx: number, at: Date) => {
  const price = brainCost(model, requestUsage(model, req), at);
  return toBoth(price.cost, price.currency, fx).cny;
};
