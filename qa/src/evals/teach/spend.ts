import { DEEPSEEK } from '../../../../backend/src/brain/providers/deepseek';
import { QWEN } from '../../../../backend/src/brain/providers/qwen';
import { buildBody } from '../../../../backend/src/brain/providers/openai-compatible';
import { brainCost, toBoth } from '../../../../backend/src/usage/cost';
import type { BrainProvider, CompleteRequest } from '../../../../backend/src/brain/types';

const requestUsage = (model: string, req: CompleteRequest) => {
  const config = [DEEPSEEK, QWEN].find((entry) => entry.model === model);
  if (!config) throw new Error(`No maximum request size for ${model}`);
  return { inputTokens: Buffer.byteLength(req.prompt) + 100, cachedInputTokens: 0, outputTokens: buildBody(config, req).max_tokens };
};

const callUntilCutOff = async (provider: BrainProvider, req: CompleteRequest, onCutOff: () => void) => {
  const signal = req.signal;
  if (!signal) return provider.complete(req);
  const cancelled = () => new Error('teaching provider call cut off; charged at request limits');
  if (signal.aborted) throw cancelled();
  const cancellation = Promise.withResolvers<never>();
  const onAbort = () => {
    onCutOff();
    cancellation.reject(cancelled());
  };
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    return await Promise.race([provider.complete(req), cancellation.promise]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
};

const asCny = (model: string, usage: ReturnType<typeof requestUsage>, fx: number, at: Date) => {
  const price = brainCost(model, usage, at);
  return toBoth(price.cost, price.currency, fx).cny;
};

export const teachSpend = (provider: BrainProvider, cap: number, fx: number, now: () => Date) => {
  const book = { spent: 0, reserved: 0, cutOffCalls: 0 };
  const cny = (usage: ReturnType<typeof requestUsage>, at = now()) => asCny(provider.model, usage, fx, at);
  const complete: BrainProvider['complete'] = (req) => {
    const usage = requestUsage(provider.model, req);
    const bound = Math.max(cny(usage), cny(usage, new Date(now().getTime() + 120_000)));
    return chargeCall(provider, req, book, cap, bound, cny);
  };
  return { provider: { ...provider, complete }, spentCny: () => book.spent, cutOffCalls: () => book.cutOffCalls };
};

type Book = { spent: number; reserved: number; cutOffCalls: number };
const chargeCall = async (provider: BrainProvider, req: CompleteRequest, book: Book, cap: number, bound: number,
  cost: (usage: ReturnType<typeof requestUsage>) => number) => {
  const left = cap - book.spent - book.reserved;
  if (bound > left) throw new Error(`stopped at the budget: ¥${left.toFixed(4)} left, call can cost ¥${bound.toFixed(4)}`);
  if (req.signal?.aborted) throw new Error('teaching provider call cancelled before it started');
  book.reserved += bound;
  const chargeCutOff = () => { book.spent += bound; book.cutOffCalls += 1; };
  try {
    const result = await callUntilCutOff(provider, { ...req, maxRetries: 0 }, chargeCutOff);
    book.spent += cost(result.usage);
    return result;
  } catch (error) {
    if (!req.signal?.aborted && /timeout|timed out/i.test(String(error))) chargeCutOff();
    throw error;
  } finally {
    book.reserved -= bound;
  }
};
