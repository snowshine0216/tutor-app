// In-process local HTTP imitation of Phoenix REST API v1 for deterministic client & loop tests.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { PhoenixSpan } from './span';

type Mode = 'normal' | 'error' | 'hang' | 'raw-error';

type FakeState = {
  cfg: { apiKey: string; project: string };
  stored: Map<string, PhoenixSpan>;
  pending: Map<string, { span: PhoenixSpan; readsLeft: number }>;
  invalid: Set<string>;
  dropOnAccept: Set<string>;
  rejectOnceIds: Set<string>;
  bodies: readonly string[];
  mode: Mode;
  errorStatus: number;
  rawErrorBody: string;
  delayReads: number;
  lastAuth: string | undefined;
  postHook: (() => void) | null;
  hanging: Set<ServerResponse>;
};

export type FakePhoenix = {
  url: string;
  close: () => Promise<void>;
  setMode: (mode: Mode, status?: number, rawBody?: string) => void;
  setVisibilityDelay: (reads: number) => void;
  flushPending: () => void;
  seed: (s: PhoenixSpan) => void;
  markInvalid: (spanId: string) => void;
  markUnstoreable: (spanId: string) => void;
  markRawReject: (spanId: string, status?: number) => void;
  onNextPost: (fn: () => void) => void;
  lastAuth: () => string | undefined;
  rawBodies: () => string[];
  storedSpans: () => PhoenixSpan[];
  storedIds: () => string[];
};

const readBody = (req: IncomingMessage): Promise<string> => new Promise((resolve) => {
  let chunks: readonly Buffer[] = [];
  req.on('data', (c: Buffer) => { chunks = [...chunks, c]; });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
});

const sendJson = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

const sendTextJson = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(JSON.stringify(body));
};

const refOf = (s: PhoenixSpan) => ({ span_id: s.context.span_id, trace_id: s.context.trace_id });

const rawRejectBody = (status: number, fallback: string) =>
  status === 422 ? { detail: [{ loc: ['body', 'data', 0, 'start_time'], msg: 'invalid' }] } : { detail: fallback };

const initState = (cfg: { apiKey: string; project: string }): FakeState => ({
  cfg, stored: new Map(), pending: new Map(), invalid: new Set(), dropOnAccept: new Set(),
  rejectOnceIds: new Set(), bodies: [], mode: 'normal', errorStatus: 500, rawErrorBody: 'bad payload',
  delayReads: 0, lastAuth: undefined, postHook: null, hanging: new Set(),
});

const storeSpan = (st: FakeState, s: PhoenixSpan) => {
  const id = s.context.span_id;
  if (st.dropOnAccept.has(id)) return;
  if (st.delayReads > 0) st.pending.set(id, { span: s, readsLeft: st.delayReads });
  else st.stored.set(id, s);
};

const rejectDuplicateBody = (data: PhoenixSpan[], dups: PhoenixSpan[], bad: PhoenixSpan[]) => ({
  error: 'Request contains invalid or duplicate spans',
  total_received: data.length,
  total_queued: data.length - dups.length - bad.length,
  total_duplicates: dups.length,
  total_invalid: bad.length,
  duplicate_spans: dups.map(refOf),
  invalid_spans: bad.map(refOf),
});

const handlePost = async (st: FakeState, req: IncomingMessage, res: ServerResponse) => {
  const raw = await readBody(req);
  st.bodies = [...st.bodies, raw];
  if (st.postHook) { const fn = st.postHook; st.postHook = null; fn(); }
  const data = (JSON.parse(raw) as { data: PhoenixSpan[] }).data;
  if (data.some((s) => st.rejectOnceIds.has(s.context.span_id))) {
    const status = st.errorStatus === 500 ? 400 : st.errorStatus;
    return sendJson(res, status, rawRejectBody(status, st.rawErrorBody));
  }
  const dups = data.filter((s) => st.stored.has(s.context.span_id) || st.pending.has(s.context.span_id));
  const bad = data.filter((s) => st.invalid.has(s.context.span_id));
  if (dups.length || bad.length) return sendTextJson(res, 400, rejectDuplicateBody(data, dups, bad));
  data.forEach((s) => storeSpan(st, s));
  return sendJson(res, 202, { status: 'queued' });
};

const promotePending = (st: FakeState, id: string) => {
  const p = st.pending.get(id);
  if (!p) return;
  if (p.readsLeft <= 0) { st.stored.set(id, p.span); st.pending.delete(id); return; }
  p.readsLeft -= 1;
};

const inWindow = (s: PhoenixSpan, url: URL): boolean => {
  const start = Date.parse(url.searchParams.get('start_time') ?? '1970-01-01T00:00:00Z');
  const end = Date.parse(url.searchParams.get('end_time') ?? '9999-12-31T00:00:00Z');
  const t = Date.parse(s.end_time);
  return t >= start && t <= end;
};

const handleGet = (st: FakeState, url: URL, res: ServerResponse, proj: string) => {
  if (proj !== st.cfg.project) return sendJson(res, 404, { detail: 'project not found' });
  const wanted = url.searchParams.getAll('span_id');
  if (wanted.length) {
    wanted.forEach((id) => promotePending(st, id));
    return sendJson(res, 200, { data: wanted.map((id) => st.stored.get(id)).filter(Boolean) });
  }
  return sendJson(res, 200, { data: [...st.stored.values()].filter((s) => inWindow(s, url)) });
};

const handleDelete = (st: FakeState, url: URL, res: ServerResponse, proj: string) => {
  if (proj !== st.cfg.project) return sendJson(res, 404, { detail: 'project not found' });
  [...st.stored.entries()].forEach(([id, s]) => { if (inWindow(s, url)) st.stored.delete(id); });
  return sendJson(res, 200, { deleted: true });
};

const routeRequest = (st: FakeState, req: IncomingMessage, res: ServerResponse) => {
  st.lastAuth = req.headers.authorization;
  if (st.mode === 'hang') { st.hanging.add(res); res.on('close', () => st.hanging.delete(res)); return; }
  if (st.lastAuth !== `Bearer ${st.cfg.apiKey}`) return sendJson(res, 401, { detail: 'unauthorized' });
  if (st.mode === 'error') return sendJson(res, st.errorStatus, { detail: 'unavailable' });
  if (st.mode === 'raw-error') return sendJson(res, st.errorStatus, { detail: st.rawErrorBody });
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const m = /^\/v1\/projects\/([^/]+)\/(spans|traces)$/.exec(url.pathname);
  if (!m) return sendJson(res, 404, { detail: 'not found' });
  const [, proj, resource] = m;
  if (req.method === 'POST' && resource === 'spans') return void handlePost(st, req, res);
  if (req.method === 'GET' && resource === 'spans') return handleGet(st, url, res, decodeURIComponent(proj));
  if (req.method === 'DELETE' && resource === 'traces') return handleDelete(st, url, res, decodeURIComponent(proj));
  return sendJson(res, 405, { detail: 'method not allowed' });
};

const closeServer = async (st: FakeState, server: ReturnType<typeof createServer>) => {
  st.hanging.forEach((r) => r.destroy());
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
};

const buildControls = (st: FakeState, server: ReturnType<typeof createServer>, port: number): FakePhoenix => ({
  url: `http://127.0.0.1:${port}`,
  close: () => closeServer(st, server),
  setMode: (m, status = 500, rawBody = 'bad payload') => { st.mode = m; st.errorStatus = status; st.rawErrorBody = rawBody; },
  setVisibilityDelay: (reads) => { st.delayReads = reads; },
  flushPending: () => { [...st.pending.values()].forEach(({ span }) => st.stored.set(span.context.span_id, span)); st.pending.clear(); },
  seed: (s) => { st.stored.set(s.context.span_id, s); },
  markInvalid: (id) => { st.invalid.add(id); },
  markUnstoreable: (id) => { st.dropOnAccept.add(id); },
  markRawReject: (id, status = 400) => { st.rejectOnceIds.add(id); st.errorStatus = status; },
  onNextPost: (fn) => { st.postHook = fn; },
  lastAuth: () => st.lastAuth,
  rawBodies: () => [...st.bodies],
  storedSpans: () => [...st.stored.values()],
  storedIds: () => [...st.stored.keys()],
});

export const startFakePhoenix = async (cfg: { apiKey: string; project: string }): Promise<FakePhoenix> => {
  const st = initState(cfg);
  const server = createServer((req, res) => routeRequest(st, req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return buildControls(st, server, (server.address() as { port: number }).port);
};
