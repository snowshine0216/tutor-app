// One model call with usage logging and a single retry on unreadable replies.
import type { ResolvedProfile } from '@tutor/shared';
import { randomUUID } from 'node:crypto';
import type { BrainProvider, CompleteRequest, CompleteResult, Effort, ImageInput } from './types';
import { createAttemptTracker, sanitizeAttempts, sanitizeHost, type CallAttemptInfo } from './providers/call-attempts';
import type { PhotoDiagnostic } from './photo-call';
import type { UsageRow } from '../usage/ledger';
import { brainCost, priceCurrency } from '../usage/cost';

export type BrainDeps = {
  provider: BrainProvider; effort: Effort; record: (r: UsageRow) => void; now: () => Date;
  keepImage?: (img: ImageInput) => string; // saves the photo for the trace page, returns its file name
  diagnostic?: (fields: PhotoDiagnostic) => void; // metadata only, supplied by the photo routes
  figures?: boolean; // FIGURES_ENABLED (T108): ask for, parse and stamp figure data; off (the default) is the original behaviour
  privateText?: boolean; // V6 (T160): omit prompt, images, reply and provider error text from usage/trace/export
  profile?: ResolvedProfile; // learner profile & active grade pack (defaults to Grade 1 pack)
};
export type FriendlyCode = 'unreadable' | 'provider_error' | 'no_items' | 'provider_unavailable' | 'timeout' | 'bad_reply';

export class FriendlyError extends Error {
  constructor(readonly code: FriendlyCode, detail: string) { super(detail); }
}

export const newId = () => randomUUID();

export type CallMeta = { purpose: string; ref: string; worksheetId?: string };
const MAX_TEXT = 20_000;

// Everything the trace page shows, kept in the local, git-ignored DB: the prompt, the photo names, the raw reply.
const traceOf = (d: BrainDeps, req: Omit<CompleteRequest, 'effort'>, meta: CallMeta): Record<string, unknown> => (
  d.privateText
    ? { private: true }
    : {
      prompt: req.prompt.slice(0, MAX_TEXT),
      images: d.keepImage ? (req.images ?? []).map(d.keepImage) : [],
      ...(meta.worksheetId ? { worksheetId: meta.worksheetId } : {}),
    }
);

const usageRow = (d: BrainDeps, meta: CallMeta, fields: Partial<UsageRow>): UsageRow => ({
  ts: d.now().getTime(), kind: 'brain', provider: d.provider.id, model: d.provider.model, effort: d.effort,
  purpose: meta.purpose, ref: meta.ref, cost: 0, currency: priceCurrency(d.provider.model), ok: true, ...fields,
});

type Request = Omit<CompleteRequest, 'effort'>;
export type Inspection<T> = { value: T; rejection?: string };

const withAttemptInfo = <T extends Record<string, unknown>>(trace: T, info: CallAttemptInfo) => {
  const host = sanitizeHost(info.host);
  const attempts = sanitizeAttempts(info.attempts);
  return { ...trace, ...(host ? { host } : {}), ...(attempts ? { attempts } : {}) };
};

const attemptInfoOf = (fromResult: CallAttemptInfo, fromTracker: CallAttemptInfo): CallAttemptInfo => ({
  host: sanitizeHost(fromResult.host) ?? sanitizeHost(fromTracker.host),
  attempts: sanitizeAttempts(fromResult.attempts) ?? sanitizeAttempts(fromTracker.attempts),
});

const providerReply = async (d: BrainDeps, req: Request, meta: CallMeta, trace: ReturnType<typeof traceOf>, end?: Promise<never>) => {
  const tracker = createAttemptTracker();
  try {
    const work = d.provider.complete({ ...req, effort: d.effort, attemptTracker: tracker });
    const result = await (end ? Promise.race([work, end]) : work);
    return { result, info: attemptInfoOf(result, tracker.snapshot()) };
  } catch (e) {
    const error = end && req.signal?.aborted && req.signal.reason instanceof FriendlyError
      ? req.signal.reason : new FriendlyError('provider_error', (e as Error).message);
    tracker.finishInFlight(error.code === 'timeout' ? 'timeout' : 'aborted');
    const safeError = d.privateText ? new FriendlyError(error.code, error.code) : error;
    d.record(usageRow(d, meta, { ok: false, error: safeError.message, meta: withAttemptInfo(trace, tracker.snapshot()) }));
    throw safeError;
  }
};

const PRIVATE_FINISH_REASONS = new Set(['stop', 'length', 'content_filter', 'tool_calls']);
const finishReasonFor = (d: BrainDeps, reason: CompleteResult['finishReason']): string | undefined => {
  if (!d.privateText) return reason || undefined;
  return reason && PRIVATE_FINISH_REASONS.has(reason) ? reason : 'other';
};

export const callCompletion = async <T>(
  d: BrainDeps, req: Request, meta: CallMeta, inspect: (result: CompleteResult) => Inspection<T>, end?: Promise<never>,
): Promise<T> => {
  const trace = traceOf(d, req, meta);
  const { result: r, info } = await providerReply(d, req, meta, trace, end);
  const { value, rejection } = inspect(r);
  const { cost, currency } = brainCost(d.provider.model, r.usage, d.now());
  // Keep local trace/replay data and billing even when the application cannot use the reply.
  const baseTrace = d.privateText ? trace : { ...trace, reply: r.text.slice(0, MAX_TEXT) };
  const finishReason = finishReasonFor(d, r.finishReason);
  const replyTrace = withAttemptInfo({ ...baseTrace, ...(finishReason ? { finishReason } : {}) }, info);
  d.record(usageRow(d, meta, { ...r.usage, cost, currency, latencyMs: r.latencyMs, meta: replyTrace,
    ...(rejection ? { ok: false, error: rejection } : {}) }));
  return value;
};

const parsedReply = <T>(parse: (text: string) => T, r: CompleteResult): Inspection<{ value: T } | { error: unknown }> => {
  try { return { value: { value: parse(r.text) } }; }
  catch (error) { return { value: { error }, rejection: 'invalid_reply' }; }
};

export const callOnce = async <T>(
  d: BrainDeps, req: Request, meta: CallMeta, parse: (text: string) => T, end?: Promise<never>,
): Promise<T> => {
  const result = await callCompletion(d, req, meta, r => parsedReply(parse, r), end);
  if ('error' in result) throw result.error;
  return result.value;
};

export const callAndParse = async <T>(d: BrainDeps, req: Request, parse: (text: string) => T, meta: CallMeta): Promise<T> => {
  const attempt = async (left: number): Promise<T> => {
    const result = await callCompletion(d, req, meta, r => parsedReply(parse, r));
    if ('value' in result) return result.value;
    if (left > 0) return attempt(left - 1);
    throw new FriendlyError('unreadable', (result.error as Error).message);
  };
  return attempt(1);
};
