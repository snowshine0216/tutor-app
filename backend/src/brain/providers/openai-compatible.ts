// One adapter for OpenAI-compatible chat APIs (DeepSeek, Qwen). Pure request/usage helpers + one I/O call.
import OpenAI from 'openai';
import type { BrainProvider, BrainProviderId, CompleteRequest, Effort } from '../types';
import type { BrainUsage } from '../../usage/cost';
import { classifyAttemptError, createAttemptTracker, safeHost, wrapFetchWithAttempts } from './call-attempts';

export type CompatConfig = {
  id: BrainProviderId;
  model: string;
  baseURL: string;
  effortBody: (e: Effort) => Record<string, unknown>;
  thinkingBudget: (e: Effort) => number;
};

const ANSWER_TOKENS = 8192;

const content = (req: CompleteRequest) => [
  ...(req.images ?? []).map((im) => ({ type: 'image_url', image_url: { url: `data:${im.mime};base64,${im.base64}` } })),
  { type: 'text', text: req.prompt },
];

export const buildBody = (cfg: CompatConfig, req: CompleteRequest) => ({
  model: cfg.model,
  messages: [{ role: 'user', content: content(req) }],
  response_format: { type: 'json_object' },
  max_tokens: req.maxTokens ?? (req.answerTokens ?? ANSWER_TOKENS) + cfg.thinkingBudget(req.effort),
  ...cfg.effortBody(req.effort),
});

// Only what the caller set: the SDK rejects a key that is present and undefined for some of its options.
export const requestOptions = ({ signal, maxRetries }: CompleteRequest) => ({
  ...(signal ? { signal } : {}),
  ...(maxRetries === undefined ? {} : { maxRetries }),
});

type RawUsage = {
  prompt_tokens?: number; completion_tokens?: number; total_tokens?: number;
  prompt_cache_hit_tokens?: number; prompt_cache_miss_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null;
  completion_tokens_details?: { reasoning_tokens?: number } | null;
} | undefined | null;

const nonNegFinite = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;

export const extractUsage = (u: RawUsage): BrainUsage => ({
  inputTokens: nonNegFinite(u?.prompt_tokens) ?? 0,
  cachedInputTokens: nonNegFinite(u?.prompt_tokens_details?.cached_tokens) ?? nonNegFinite(u?.prompt_cache_hit_tokens) ?? 0,
  outputTokens: nonNegFinite(u?.completion_tokens) ?? 0,
  reasoningTokens: nonNegFinite(u?.completion_tokens_details?.reasoning_tokens) ?? 0,
});

type CompatOptions = { fetch?: typeof fetch };

const toCompleteResult = (res: OpenAI.ChatCompletion, t0: number, info: ReturnType<ReturnType<typeof createAttemptTracker>['snapshot']>) => {
  const choice = res.choices[0];
  return {
    text: choice?.message?.content ?? '', finishReason: choice?.finish_reason,
    usage: extractUsage(res.usage as RawUsage), latencyMs: Date.now() - t0, ...info,
  };
};

const runComplete = async (
  client: OpenAI, cfg: CompatConfig, baseFetch: typeof fetch, host: string | undefined, req: CompleteRequest,
) => {
  const t0 = Date.now();
  const tracker = req.attemptTracker ?? createAttemptTracker(host);
  if (host) tracker.setHost(host);
  const callClient = client.withOptions({ fetch: wrapFetchWithAttempts(baseFetch, tracker, req.signal) });
  // Provider-specific fields (thinking, enable_thinking, …) are top-level body properties in the Node SDK.
  const body = buildBody(cfg, req) as unknown as OpenAI.ChatCompletionCreateParamsNonStreaming;
  try {
    return toCompleteResult(await callClient.chat.completions.create(body, requestOptions(req)), t0, tracker.snapshot());
  } catch (err) {
    tracker.finishInFlight(classifyAttemptError(err, req.signal));
    throw err;
  } finally { tracker.finishInFlight('aborted'); }
};

export const makeCompatProvider = (cfg: CompatConfig, apiKey: string, opts: CompatOptions = {}): BrainProvider => {
  const client = new OpenAI({ apiKey, baseURL: cfg.baseURL, timeout: 120_000, maxRetries: 1 });
  const host = safeHost(cfg.baseURL);
  const baseFetch = opts.fetch ?? globalThis.fetch;
  return { id: cfg.id, model: cfg.model, complete: (req) => runComplete(client, cfg, baseFetch, host, req) };
};
