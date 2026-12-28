// All prices in one place. Update the row and its date when a provider changes prices.
export type Currency = 'USD' | 'CNY';
export type TokenRates = { input: number; cachedInput: number; output: number }; // per 1M tokens

export type BrainPrice = {
  currency: Currency; source: string; checked: string;
  rates: (at: Date) => TokenRates;
};

const DEEPSEEK_OFF_PEAK: TokenRates = { input: 0.15, cachedInput: 0.003, output: 0.6 };
const DEEPSEEK_PEAK: TokenRates = { input: 0.3, cachedInput: 0.006, output: 1.2 };

// Mon–Fri 01:00–04:00 and 06:00–10:00 UTC (api-docs.deepseek.com/quick_start/pricing).
export const isDeepseekPeak = (at: Date): boolean => {
  const day = at.getUTCDay();
  const mins = at.getUTCHours() * 60 + at.getUTCMinutes();
  const weekday = day >= 1 && day <= 5;
  return weekday && ((mins >= 60 && mins < 240) || (mins >= 360 && mins < 600));
};

export const BRAIN_PRICES: Record<string, BrainPrice> = {
  'deepseek-flash': {
    currency: 'USD', source: 'https://api-docs.deepseek.com/quick_start/pricing/', checked: '2026-12-10',
    rates: (at) => (isDeepseekPeak(at) ? DEEPSEEK_PEAK : DEEPSEEK_OFF_PEAK),
  },
  'qwen3.8-flash': {
    // Beijing (China mainland) row from the parent's Bailian console (2026-12-10): ¥ per 1M tokens.
    // Explicit-cache creation (¥1.25) is not used; implicit cache hits are ¥0.1.
    currency: 'CNY', source: 'Bailian console price table (China mainland / Beijing), parent screenshot', checked: '2026-12-10',
    rates: () => ({ input: 0.8, cachedInput: 0.1, output: 2.7 }),
  },
};

// Seeduplex ¥ per token, from the parent's Volcano Engine console price table (2026-12-10).
export const VOICE_PRICE = {
  currency: 'CNY' as const, checked: '2026-12-10',
  perToken: { inputText: 0.00001, inputAudio: 0.00008, cachedText: 0.000005, cachedAudio: 0.000005, outputText: 0.00008, outputAudio: 0.0003 },
};

type SpeechPrice = {
  currency: Currency; source: string; checked: string;
  perSecondCny: number | null;
};

export const SPEECH_PRICES: Record<string, SpeechPrice> = {
  'qwen3-asr-flash': {
    // waits for the parent's console price
    currency: 'CNY', source: 'Bailian console price table (China mainland / Beijing)', checked: '2026-12-28',
    perSecondCny: null,
  },
};
