// Pure attempt-tracking and sanitization helpers for OpenAI-compatible model calls (T142).
type AttemptOutcome = number | 'network' | 'timeout' | 'aborted';
export type CallAttempt = { ms: number; headersMs?: number; outcome: AttemptOutcome };
export type CallAttemptInfo = { host?: string; attempts?: CallAttempt[] };
type AttemptHandle = {
  markHeaders: (fallbackOutcome?: AttemptOutcome) => void; finish: (outcome: AttemptOutcome) => void;
  stop: (outcome: 'timeout' | 'aborted') => void; // the call gave up on it: that is the outcome, not an unread error status
};

export type AttemptTracker = {
  setHost: (raw: string) => void;
  begin: () => AttemptHandle;
  finishInFlight: (outcome: 'network' | 'timeout' | 'aborted') => void;
  snapshot: () => CallAttemptInfo;
};

const FIXED_OUTCOMES = new Set(['network', 'timeout', 'aborted']);
const TIMEOUT_CODES = new Set([
  'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_CONNECT_TIMEOUT', 'ETIMEDOUT',
]);
const SAFE_HOST = /^[a-z0-9.\-:\[\]]+$/;
const HOST_LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const HOST_LABELS = new RegExp(`^(?:\\[.+\\]|${HOST_LABEL}(?:\\.${HOST_LABEL})*)$`);

const isHttpStatus = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 100 && v <= 599;
const isOkStatus = (v: number): boolean => v >= 200 && v < 300;
const isOutcome = (v: unknown): v is AttemptOutcome =>
  isHttpStatus(v) || (typeof v === 'string' && FIXED_OUTCOMES.has(v));
const isNonNegFinite = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

export const safeHost = (baseURL: string): string | undefined => {
  try {
    const host = new URL(baseURL).hostname.toLowerCase().replace(/\.$/, '');
    return host && SAFE_HOST.test(host) ? host : undefined;
  } catch { return undefined; }
};

export const sanitizeHost = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || value.length > 253) return undefined;
  const host = value.toLowerCase();
  return safeHost(`http://${host}`) === host && HOST_LABELS.test(host) ? host : undefined;
};

const oneAttempt = (value: unknown): CallAttempt | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { ms, headersMs, outcome } = value as { ms?: unknown; headersMs?: unknown; outcome?: unknown };
  if (!isNonNegFinite(ms) || !isOutcome(outcome)) return null;
  return { ms: Math.round(ms), ...(isNonNegFinite(headersMs) ? { headersMs: Math.round(headersMs) } : {}), outcome };
};

export const sanitizeAttempts = (value: unknown): CallAttempt[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const clean = value.map(oneAttempt).filter((a): a is CallAttempt => a !== null);
  return clean.length ? clean : undefined;
};

const isTimeoutReason = (reason: unknown): boolean =>
  reason instanceof Error && (reason.name === 'TimeoutError' || ('code' in reason && reason.code === 'timeout'));

const hasTimeoutMarker = (err: unknown): boolean => {
  if (!(err instanceof Error)) return false;
  if (err.name === 'TimeoutError') return true;
  const cause = 'cause' in err ? err.cause : undefined;
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : '';
  return TIMEOUT_CODES.has(code) || /timed? ?out/i.test(`${err.message} ${cause instanceof Error ? cause.message : ''}`);
};

const isAbortError = (err: unknown): boolean =>
  err instanceof Error && (err.name === 'AbortError' || err.name === 'APIUserAbortError');

export const classifyAttemptError = (
  err: unknown, callerSignal?: AbortSignal, attemptSignal?: AbortSignal,
): 'network' | 'timeout' | 'aborted' => {
  if (callerSignal?.aborted) return isTimeoutReason(callerSignal.reason) ? 'timeout' : 'aborted';
  if (hasTimeoutMarker(err)) return 'timeout';
  if (attemptSignal?.aborted && isAbortError(err)) return 'timeout';
  return isAbortError(err) ? 'aborted' : 'network';
};

const classifyCancelReason = (reason: unknown, callerSignal?: AbortSignal, attemptSignal?: AbortSignal) => {
  if (callerSignal?.aborted) return isTimeoutReason(callerSignal.reason) ? 'timeout' : 'aborted';
  if (attemptSignal?.aborted) return 'timeout';
  return reason instanceof Error ? classifyAttemptError(reason) : 'aborted';
};

type Entry = { start: number; ms: number; headersMs?: number; outcome: AttemptOutcome | null; fallbackOutcome?: AttemptOutcome };

const settle = (entry: Entry, clock: () => number, outcome: AttemptOutcome) => {
  if (entry.outcome !== null) return;
  entry.ms = Math.max(0, Math.round(clock() - entry.start));
  entry.outcome = entry.fallbackOutcome ?? outcome;
};

const toPublic = (e: Entry): CallAttempt =>
  ({ ms: e.ms, ...(e.headersMs === undefined ? {} : { headersMs: e.headersMs }), outcome: e.outcome! });

const makeEntryHandle = (entry: Entry, clock: () => number): AttemptHandle => ({
  markHeaders: (fallbackOutcome) => {
    if (entry.outcome !== null || entry.headersMs !== undefined) return;
    entry.headersMs = Math.max(0, Math.round(clock() - entry.start));
    if (fallbackOutcome !== undefined) entry.fallbackOutcome = fallbackOutcome;
  },
  finish: (outcome) => settle(entry, clock, outcome),
  stop: (outcome) => { if (entry.outcome === null) entry.fallbackOutcome = outcome; settle(entry, clock, outcome); },
});

export const createAttemptTracker = (
  initialHost?: string, clock: () => number = () => performance.now(),
): AttemptTracker => {
  let host = sanitizeHost(initialHost);
  const entries: Entry[] = [];
  return {
    setHost: (raw) => { host = sanitizeHost(raw) ?? host; },
    begin: () => {
      const entry: Entry = { start: clock(), ms: 0, outcome: null };
      entries.push(entry);
      return makeEntryHandle(entry, clock);
    },
    finishInFlight: (outcome) => { for (const entry of entries) settle(entry, clock, outcome); },
    snapshot: () => {
      const attempts = entries.filter((e) => e.outcome !== null).map(toPublic);
      return { ...(host ? { host } : {}), ...(attempts.length ? { attempts } : {}) };
    },
  };
};

const pullChunk = async (
  reader: ReadableStreamDefaultReader<Uint8Array>, controller: ReadableStreamDefaultController<Uint8Array>,
  status: number, handle: AttemptHandle, callerSignal?: AbortSignal, attemptSignal?: AbortSignal,
) => {
  try {
    const { done, value } = await reader.read();
    if (done) { handle.finish(status); controller.close(); return; }
    controller.enqueue(value);
  } catch (err) {
    handle.finish(isOkStatus(status) ? classifyAttemptError(err, callerSignal, attemptSignal) : status);
    controller.error(err);
  }
};

const wrapBodyStream = (
  body: ReadableStream<Uint8Array>, status: number, handle: AttemptHandle,
  callerSignal?: AbortSignal, attemptSignal?: AbortSignal,
): ReadableStream<Uint8Array> => {
  const reader = body.getReader();
  const ok = isOkStatus(status);
  return new ReadableStream<Uint8Array>({
    pull: (controller) => pullChunk(reader, controller, status, handle, callerSignal, attemptSignal),
    cancel: async (reason) => {
      handle.finish(ok ? classifyCancelReason(reason, callerSignal, attemptSignal) : status);
      await reader.cancel(reason).catch(() => undefined);
    },
  });
};

const wrapResponse = (
  res: Response, handle: AttemptHandle, callerSignal?: AbortSignal, attemptSignal?: AbortSignal,
): Response => {
  if (!isHttpStatus(res.status)) { handle.markHeaders(); handle.finish('network'); return res; }
  handle.markHeaders(isOkStatus(res.status) ? undefined : res.status);
  if (!res.body) { handle.finish(res.status); return res; }
  const stream = wrapBodyStream(res.body, res.status, handle, callerSignal, attemptSignal);
  const wrapped = new Response(stream, { status: res.status, statusText: res.statusText, headers: res.headers });
  Object.defineProperty(wrapped, 'url', { value: res.url, enumerable: true });
  return wrapped;
};

export const wrapFetchWithAttempts = (
  baseFetch: typeof fetch, tracker: AttemptTracker, callerSignal?: AbortSignal,
): typeof fetch => async (input, init) => {
  const handle = tracker.begin();
  const attemptSignal = init?.signal ?? undefined;
  // A body may notice an abort seconds later, or never: the attempt ends here, before any retry is recorded.
  const stopped = () => handle.stop(callerSignal?.aborted && !isTimeoutReason(callerSignal.reason) ? 'aborted' : 'timeout');
  attemptSignal?.addEventListener('abort', stopped, { once: true });
  try {
    const res = await baseFetch(input, init);
    return wrapResponse(res, handle, callerSignal, attemptSignal);
  } catch (err) {
    handle.finish(classifyAttemptError(err, callerSignal, attemptSignal));
    throw err;
  }
};
