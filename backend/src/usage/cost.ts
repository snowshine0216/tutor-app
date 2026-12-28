import { BRAIN_PRICES, SPEECH_PRICES, VOICE_PRICE, type Currency } from './prices';
import type { VoiceUsage } from '../voice/seeduplex/events';

export { isDeepseekPeak } from './prices';

// inputTokens is the total prompt size; cachedInputTokens is the cached part of it.
// outputTokens already includes any reasoning tokens (OpenAI-compatible convention).
export type BrainUsage = { inputTokens: number; cachedInputTokens: number; outputTokens: number; reasoningTokens?: number };
export type Cost = { cost: number; currency: Currency; unpriced?: true };

export const brainCost = (model: string, u: BrainUsage, at: Date): Cost => {
  const price = BRAIN_PRICES[model];
  if (!price) return { cost: 0, currency: 'USD', unpriced: true };
  const r = price.rates(at);
  const miss = Math.max(0, u.inputTokens - u.cachedInputTokens);
  return { cost: (miss * r.input + u.cachedInputTokens * r.cachedInput + u.outputTokens * r.output) / 1e6, currency: price.currency };
};

// The currency a model is priced (and logged) in, also for failed calls that cost nothing.
export const priceCurrency = (model: string): Currency => BRAIN_PRICES[model]?.currency ?? 'USD';

export const voiceCost = (u: VoiceUsage): Cost => {
  const p = VOICE_PRICE.perToken;
  const parts = [
    u.inputText * p.inputText, u.inputAudio * p.inputAudio, u.cachedText * p.cachedText,
    u.cachedAudio * p.cachedAudio, u.outputText * p.outputText, u.outputAudio * p.outputAudio,
  ];
  return { cost: parts.reduce((a, b) => a + b, 0), currency: VOICE_PRICE.currency };
};

export const speechCost = (model: string, seconds: number | undefined): Cost => {
  const price = SPEECH_PRICES[model];
  const valid = typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0;
  if (!price || !valid) return { cost: 0, currency: price?.currency ?? 'CNY', unpriced: true };
  return { cost: seconds * price.perSecondCny, currency: price.currency };
};

export const toBoth = (amount: number, currency: Currency, fx: number) =>
  currency === 'USD' ? { usd: amount, cny: amount * fx } : { usd: amount / fx, cny: amount };
