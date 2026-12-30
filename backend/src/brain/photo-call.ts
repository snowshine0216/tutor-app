import { PHOTO_SERVER_MS } from '@tutor/shared';
import { callCompletion, FriendlyError, type BrainDeps, type CallMeta, type Inspection } from './call';
import { extractJson } from './parse';
import type { CompleteRequest, CompleteResult } from './types';

const FINISH_REASONS = ['stop', 'length', 'content_filter', 'tool_calls', 'function_call'];

type Reason = 'invalid_reply' | 'unreadable' | 'inventory_mismatch' | 'token_limit' |
  'reading_fields' | 'reading_questions_skipped' | 'grade_items_skipped' | 'no_items';
export type PhotoDiagnostic = { reason: Reason; outputBytes: number; finishReason: string };
export type ReportPhotoReply = (reason: Reason) => void;
type PhotoRequest = Pick<CompleteRequest, 'prompt' | 'images' | 'answerTokens'>;
type Parsed<T> = { value: T; retry?: 'inventory_mismatch' } | { error: FriendlyError };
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

const rejected = <T>(error: FriendlyError, rejection: Reason, retry = false): Inspection<Attempt<T>> =>
  ({ value: { error, retry }, rejection });

const unreadableReply = <T>(report: ReportPhotoReply) => {
  report('unreadable');
  return rejected<T>(new FriendlyError('unreadable', 'The model could not read the photo'), 'unreadable');
};

const parseAttempt = <T>(d: BrainDeps, reply: CompleteResult, parse: Parser<T>): Inspection<Attempt<T>> => {
  const report = reportFor(d, reply);
  const cutOff = reply.finishReason === 'length';
  if (cutOff) report('token_limit');
  try {
    const json = extractJson(reply.text);
    if (unreadable(json)) return unreadableReply<T>(report);
    const parsed = parse(json, report, cutOff);
    if ('error' in parsed) return rejected(parsed.error, 'no_items');
    if (parsed.retry) report(parsed.retry);
    return { value: { value: parsed.value, retry: Boolean(parsed.retry) && !cutOff } };
  } catch {
    const reason = cutOff ? 'token_limit' : 'invalid_reply';
    if (!cutOff) report(reason);
    return rejected(badReply(), reason, !cutOff);
  }
};

type Deadline = { signal: AbortSignal; end: Promise<never>; started: number };

const oneAttempt = async <T>(d: BrainDeps, req: PhotoRequest, meta: CallMeta, parse: Parser<T>, deadline: Deadline): Promise<Attempt<T>> => {
  try {
    return await callCompletion(d, { ...req, signal: deadline.signal }, meta, reply => parseAttempt(d, reply, parse), deadline.end);
  } catch (error) {
    if (!(error instanceof FriendlyError)) throw error;
    return { retry: false, error };
  }
};

const resolveAttempt = <T>(result: Attempt<T>): T => {
  if ('error' in result) throw result.error;
  return result.value;
};

const withinBudget = async <T>(work: (deadline: Deadline) => Promise<T>): Promise<T> => {
  const started = performance.now();
  const controller = new AbortController();
  const { promise, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    const error = timeout();
    controller.abort(error);
    reject(error);
  }, PHOTO_SERVER_MS);
  try { return await work({ signal: controller.signal, end: promise, started }); }
  finally { clearTimeout(timer); }
};

export const callPhoto = <T>(d: BrainDeps, req: PhotoRequest, meta: CallMeta, parse: Parser<T>): Promise<T> =>
  withinBudget(async deadline => {
    const first = await oneAttempt(d, req, meta, parse, deadline);
    if (!first.retry || performance.now() - deadline.started > PHOTO_SERVER_MS / 2) return resolveAttempt(first);
    const second = await oneAttempt(d, req, meta, parse, deadline);
    // The first readable page survives any rejected retry, including a provider that ignores abort.
    if ('value' in first && 'error' in second) return first.value;
    return resolveAttempt(second);
  });
