import type { Config } from '../config';
import type { BrainProvider, BrainProviderId } from './types';
import { makeCompatProvider, type CompatConfig } from './providers/openai-compatible';
import { DEEPSEEK } from './providers/deepseek';
import { QWEN } from './providers/qwen';

export const BRAIN_MODELS = [
  { id: 'deepseek', model: DEEPSEEK.model, label: 'DeepSeek Flash' },
  { id: 'qwen', model: QWEN.model, label: 'Qwen 3.8 Flash' },
] as const satisfies ReadonlyArray<{ id: BrainProviderId; model: string; label: string }>;

const compatConfig = (id: BrainProviderId, cfg: Config): CompatConfig =>
  id === 'deepseek' ? DEEPSEEK : { ...QWEN, baseURL: cfg.dashscopeBaseUrl ?? QWEN.baseURL };

export const makeProvider = (id: BrainProviderId, cfg: Config): BrainProvider | null => {
  const key = cfg.keys[id];
  return key ? makeCompatProvider(compatConfig(id, cfg), key) : null;
};
