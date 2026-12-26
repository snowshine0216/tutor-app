import { callCompletion, FriendlyError, type BrainDeps, type CallMeta } from './call';
import { extractJson } from './parse';
import type { CompleteRequest, CompleteResult } from './types';

const PHOTO_BUDGET_MS = 150_000;
const FINISH_REASONS = ['stop', 'length', 'content_filter', 'tool_calls', 'function_call'];

type Reason = 'invalid_reply' | 'unreadable' | 'inventory_mismatch' | 'token_limit' |
  'reading_fields' | 'reading_questions_skipped' | 'grade_items_skipped' | 'no_items';
export type PhotoDiagnostic = { reason: Reason; outputBytes: number; finishReason: string };
export type ReportPhotoReply = (reason: Reason) => void;
type PhotoRequest = Pick<CompleteRequest, 'prompt' | 'images'>;
type Parsed<T> = { value: T; retry?: 'inventory_mismatch' };
type Parser<T> = (value: unknown, report: ReportPhotoReply, cutOff: boolean) => Parsed<T>;
type Attempt<T> = { value: T; retry: boolean } | { retry: boolean; error: FriendlyError };

const badReply = () => new FriendlyError('bad_reply', 'Could not parse the model reply');
const timeout = () => new FriendlyError('timeout', 'Photo request timed out');

const reportFor = (d: BrainDeps, r: CompleteResult): ReportPhotoReply => {
  const outputBytes = Buffer.byteLength(r.text);
  const finishReason = r.finishReason && FINISH_REASONS.includes(r.finishReason) ? r.finishReason : 'unknown';
  return reason => d.diagnostic?.({ reason, outputBytes, finishReason });
};

const unreadable = (value: unknown) =>
  value !== null && typeof value === 'object' && 'unreadable' in value && value.unreadable === true;

const parseAttempt = <T>(d: BrainDeps, reply: CompleteResult, parse: Parser<T>): Attempt<T> => {
  const report = reportFor(d, reply);
  const cutOff = reply.finishReason === 'length';
  if (cutOff) report('token_limit');
  try {
    const json = extractJson(reply.text);
    if (unreadable(json)) {
      report('unreadable');
      return { retry: false, error: new FriendlyError('unreadable', 'The model could not read the photo') };
    }
    const parsed = parse(json, report, cutOff);
    if (parsed.retry) report(parsed.retry);
    return { value: parsed.value, retry: Boolean(parsed.retry) && !cutOff };
  } catch {
    if (!cutOff) report('invalid_reply');
    return { retry: !cutOff, error: badReply() };
  }
};

const oneAttempt = async <T>(d: BrainDeps, req: PhotoRequest, meta: CallMeta, parse: Parser<T>, signal: AbortSignal) => {
  try {
    const reply = await callCompletion(d, { ...req, signal }, meta);
    signal.throwIfAborted();
    return parseAttempt(d, reply, parse);
  } catch (error) {
    if (signal.aborted || !(error instanceof FriendlyError)) throw error;
    return { retry: false, error };
  }
};

const resolveAttempt = <T>(result: Attempt<T>): T => {
  if ('error' in result) throw result.error;
  return result.value;
};

const withinBudget = async <T>(work: (signal: AbortSignal, started: number) => Promise<T>): Promise<T> => {
  const started = performance.now();
  const controller = new AbortController();
  const { promise, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    const error = timeout();
    reject(error);
    controller.abort(error);
  }, PHOTO_BUDGET_MS);
  try { return await Promise.race([promise, work(controller.signal, started)]); }
  finally { clearTimeout(timer); }
};

export const callPhoto = <T>(d: BrainDeps, req: PhotoRequest, meta: CallMeta, parse: Parser<T>): Promise<T> =>
  withinBudget(async (signal, started) => {
    const first = await oneAttempt(d, req, meta, parse, signal);
    if (!first.retry || performance.now() - started > PHOTO_BUDGET_MS / 2) return resolveAttempt(first);
    const second = await oneAttempt(d, req, meta, parse, signal);
    // A malformed retry should not erase questions already transcribed on the first attempt.
    if ('value' in first && 'error' in second) return first.value;
    return resolveAttempt(second);
  });
