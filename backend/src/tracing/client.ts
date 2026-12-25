// Minimal HTTP client for Phoenix REST API v1 (docs/SPEC-tracing.md §3–4). No extra dependencies.
import type { TracingConfig } from './settings';
import type { PhoenixSpan } from './span';

const EPOCH_ISO = '1970-01-01T00:00:00Z';
const DEFAULT_TIMEOUT_MS = 10_000;
const BAD_PAYLOAD_CODES = new Set([400, 413, 422]);

type PostResult =
  | { kind: 'accepted' }
  | { kind: 'rejected'; duplicateIds: string[]; invalidIds: string[] }
  | { kind: 'bad_payload'; code: string }
  | { kind: 'error'; code: string };
type FetchIdsResult = { kind: 'ok'; ids: string[] } | { kind: 'error'; code: string };
type ClearResult = { kind: 'ok' } | { kind: 'error'; code: string };
type EmptyResult = { kind: 'ok'; empty: boolean } | { kind: 'error'; code: string };

export type PhoenixClient = {
  postSpans: (spans: readonly PhoenixSpan[]) => Promise<PostResult>;
  fetchSpanIds: (spanIds: readonly string[]) => Promise<FetchIdsResult>;
  deleteTraces: (endMs: number) => Promise<ClearResult>;
  checkEmpty: (endMs: number) => Promise<EmptyResult>;
};

type ClientOptions = TracingConfig & { timeoutMs?: number; fetcher?: typeof fetch; signal?: AbortSignal };
type Requester = (path: string, init: RequestInit) => Promise<Response>;

const errorCodeOf = (err: unknown): string => {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
  return name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network';
};

const spanIdOf = (item: unknown): string | undefined => {
  if (typeof item === 'string') return item;
  if (!item || typeof item !== 'object') return undefined;
  const o = item as Record<string, unknown>;
  if (typeof o.span_id === 'string') return o.span_id;
  const ctx = o.context as Record<string, unknown> | undefined;
  return typeof ctx?.span_id === 'string' ? ctx.span_id : undefined;
};

const idsFromList = (list: unknown): string[] =>
  Array.isArray(list) ? list.map(spanIdOf).filter((id): id is string => Boolean(id)) : [];

const safeParse = (text: string): unknown => {
  try { return JSON.parse(text); } catch { return null; }
};

const parseDetail = (raw: unknown): { duplicateIds: string[]; invalidIds: string[] } | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const wrapped = (raw as Record<string, unknown>).detail;
  const obj = typeof wrapped === 'string' ? safeParse(wrapped) : (wrapped ?? raw);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const o = obj as Record<string, unknown>;
  if (!Array.isArray(o.duplicate_spans) && !Array.isArray(o.invalid_spans)) return null;
  return { duplicateIds: idsFromList(o.duplicate_spans), invalidIds: idsFromList(o.invalid_spans) };
};

const windowQuery = (endMs: number) =>
  `start_time=${encodeURIComponent(EPOCH_ISO)}&end_time=${encodeURIComponent(new Date(endMs).toISOString())}`;

const sendPost = async (request: Requester, spans: readonly PhoenixSpan[]): Promise<PostResult> => {
  try {
    const res = await request('/spans', { method: 'POST', body: JSON.stringify({ data: spans }) });
    if (res.status === 200 || res.status === 202) return { kind: 'accepted' };
    if (res.status === 400) {
      const parsed = parseDetail(safeParse(await res.text()));
      if (parsed) return { kind: 'rejected', ...parsed };
    }
    if (BAD_PAYLOAD_CODES.has(res.status)) return { kind: 'bad_payload', code: `http_${res.status}` };
    return { kind: 'error', code: `http_${res.status}` };
  } catch (e) { return { kind: 'error', code: errorCodeOf(e) }; }
};

const sendFetchIds = async (request: Requester, spanIds: readonly string[]): Promise<FetchIdsResult> => {
  if (spanIds.length === 0) return { kind: 'ok', ids: [] };
  const query = [...spanIds.map((id) => `span_id=${encodeURIComponent(id)}`), 'limit=100'].join('&');
  try {
    const res = await request(`/spans?${query}`, { method: 'GET' });
    if (!res.ok) return { kind: 'error', code: `http_${res.status}` };
    const body = safeParse(await res.text()) as { data?: unknown } | null;
    if (!body || !Array.isArray(body.data)) return { kind: 'error', code: 'bad_response' };
    return { kind: 'ok', ids: idsFromList(body.data) };
  } catch (e) { return { kind: 'error', code: errorCodeOf(e) }; }
};

const sendDelete = async (request: Requester, endMs: number): Promise<ClearResult> => {
  try {
    const res = await request(`/traces?${windowQuery(endMs)}`, { method: 'DELETE' });
    return res.ok || res.status === 404 ? { kind: 'ok' } : { kind: 'error', code: `http_${res.status}` };
  } catch (e) { return { kind: 'error', code: errorCodeOf(e) }; }
};

const sendCheckEmpty = async (request: Requester, endMs: number): Promise<EmptyResult> => {
  try {
    const res = await request(`/spans?${windowQuery(endMs)}&limit=1`, { method: 'GET' });
    if (res.status === 404) return { kind: 'ok', empty: true };
    if (!res.ok) return { kind: 'error', code: `http_${res.status}` };
    const body = safeParse(await res.text()) as { data?: unknown } | null;
    if (!body || !Array.isArray(body.data)) return { kind: 'error', code: 'bad_response' };
    return { kind: 'ok', empty: body.data.length === 0 };
  } catch (e) { return { kind: 'error', code: errorCodeOf(e) }; }
};

export const createPhoenixClient = (opts: ClientOptions): PhoenixClient => {
  const base = `${opts.url}/v1/projects/${encodeURIComponent(opts.project)}`;
  const fetcher = opts.fetcher ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const headers = { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' };
  const request: Requester = (path, init) => {
    const timer = AbortSignal.timeout(timeoutMs);
    const signal = opts.signal ? AbortSignal.any([timer, opts.signal]) : timer;
    return fetcher(`${base}${path}`, { ...init, headers, redirect: 'error', signal });
  };
  return {
    postSpans: (spans) => sendPost(request, spans),
    fetchSpanIds: (ids) => sendFetchIds(request, ids),
    deleteTraces: (endMs) => sendDelete(request, endMs),
    checkEmpty: (endMs) => sendCheckEmpty(request, endMs),
  };
};
