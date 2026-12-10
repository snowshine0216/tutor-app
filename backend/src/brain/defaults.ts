import { KEY_VARS, type Config } from '../config';
import type { BrainPick, BrainSlot } from '../deps';
import type { BrainProviderId, Effort } from './types';
import { makeProvider } from './registry';

export type BrainChoice = { provider: BrainProviderId; effort: Effort };

// Parent decision 2026-12-10: Qwen read all 5 synthetic items right (DeepSeek misread ">" as "<").
export const DEFAULT_BRAIN: Record<BrainSlot, BrainChoice> = {
  grading: { provider: 'qwen', effort: 'low' },
  practice: { provider: 'deepseek', effort: 'off' },
};

export const pickBrain = (cfg: Config, choice: BrainChoice): BrainPick => {
  const provider = makeProvider(choice.provider, cfg);
  return provider ? { provider, effort: choice.effort } : { missing: KEY_VARS[choice.provider] };
};
