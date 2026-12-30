import type { BrainUsage } from '../usage/cost';
import type { AttemptTracker, CallAttempt } from './providers/call-attempts';

export type Effort = 'off' | 'low' | 'medium' | 'high';
export const EFFORTS: readonly Effort[] = ['off', 'low', 'medium', 'high'];
export type BrainProviderId = 'deepseek' | 'qwen';

export type ImageInput = { mime: string; base64: string };
export type CompleteRequest = {
  prompt: string; images?: readonly ImageInput[]; effort: Effort; maxTokens?: number;
  /** Override the default answer-token allowance before adding the thinking budget. */
  answerTokens?: number;
  /** Ends the request early; the provider may still bill it. */
  signal?: AbortSignal;
  /** The client's own retries for this request only. */
  maxRetries?: number;
  /** Collects per-attempt HTTP timings and provider host for this call only. */
  attemptTracker?: AttemptTracker;
};
export type CompleteResult = {
  text: string; usage: BrainUsage; latencyMs: number; finishReason?: string | null;
  host?: string; attempts?: CallAttempt[];
};

export type BrainProvider = {
  id: BrainProviderId;
  model: string;
  complete: (req: CompleteRequest) => Promise<CompleteResult>;
};
