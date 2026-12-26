import type { BrainUsage } from '../usage/cost';

export type Effort = 'off' | 'low' | 'medium' | 'high';
export const EFFORTS: readonly Effort[] = ['off', 'low', 'medium', 'high'];
export type BrainProviderId = 'deepseek' | 'qwen';

export type ImageInput = { mime: string; base64: string };
export type CompleteRequest = {
  prompt: string; images?: readonly ImageInput[]; effort: Effort; maxTokens?: number;
  /** Ends the request early; the provider may still bill it. */
  signal?: AbortSignal;
  /** The client's own retries for this request only. */
  maxRetries?: number;
};
export type CompleteResult = { text: string; usage: BrainUsage; latencyMs: number; finishReason?: string | null };

export type BrainProvider = {
  id: BrainProviderId;
  model: string;
  complete: (req: CompleteRequest) => Promise<CompleteResult>;
};
