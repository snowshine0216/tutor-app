// Offline local fake R2 HTTP server verifying SigV4 signatures, expiry, CORS, and HTTP Range 206.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DiaryMediaConfig } from './media-config';
import { parseByteRange, verifyAuthHeader, verifyPresigned } from './fake-r2-verify';

type StoredObject = { body: Buffer; contentType: string };
type FakeR2Request = { method: string; key: string; range: string | null; status: number };

export type FakeR2 = {
  url: string;
  config: DiaryMediaConfig;
  requests: FakeR2Request[];
  has: (key: string) => boolean;
  size: () => number;
  putRaw: (key: string, body: Buffer, contentType: string) => void;
  failNextDelete: (count: number) => void;
  close: () => Promise<void>;
};

const setCors = (res: ServerResponse, req: IncomingMessage, allowedOrigin: string) => {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', allowedOrigin === '*' ? (origin ?? '*') : allowedOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, HEAD, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type, range');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, Content-Length, Content-Range, Accept-Ranges');
};

const readBody = (req: IncomingMessage): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

const sendGet = (res: ServerResponse, req: IncomingMessage, obj: StoredObject): number => {
  res.setHeader('Content-Type', obj.contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  if (!req.headers.range) { res.writeHead(200, { 'Content-Length': String(obj.body.length) }); res.end(obj.body); return 200; }
  const range = parseByteRange(req.headers.range, obj.body.length);
  if (range === 'invalid') { res.writeHead(416, { 'Content-Range': `bytes */${obj.body.length}` }); res.end(); return 416; }
  const slice = obj.body.subarray(range[0], range[1] + 1);
  res.writeHead(206, { 'Content-Range': `bytes ${range[0]}-${range[1]}/${obj.body.length}`, 'Content-Length': String(slice.length) });
  res.end(slice);
  return 206;
};

const extractKey = (pathname: string, bucket: string): string | null => {
  const prefix = `/${bucket}/`;
  if (!pathname.startsWith(prefix)) return null;
  const raw = pathname.slice(prefix.length);
  return raw ? decodeURIComponent(raw) : null;
};

const endStatus = (res: ServerResponse, status: number): number => {
  res.writeHead(status);
  res.end();
  return status;
};

type StoreCtx = {
  objects: Map<string, StoredObject>;
  bucket: string; keyId: string; keySecret: string; now: () => number; deleteFails: number;
};

const handlePut = async (ctx: StoreCtx, req: IncomingMessage, res: ServerResponse, url: URL, key: string): Promise<number> => {
  if (!verifyPresigned(req, url, ctx.keySecret, ctx.keyId, ctx.now())) return endStatus(res, 403);
  const body = await readBody(req);
  const contentType = String(req.headers['content-type'] ?? 'application/octet-stream');
  const declared = req.headers['content-length'];
  if (declared !== undefined && Number(declared) !== body.length) return endStatus(res, 400);
  ctx.objects.set(key, { body, contentType });
  return endStatus(res, 200);
};

const handleHead = (ctx: StoreCtx, req: IncomingMessage, res: ServerResponse, url: URL, key: string): number => {
  if (!verifyAuthHeader(req, url, ctx.keySecret, ctx.keyId)) return endStatus(res, 403);
  const obj = ctx.objects.get(key);
  if (!obj) return endStatus(res, 404);
  res.writeHead(200, { 'Content-Length': String(obj.body.length), 'Content-Type': obj.contentType });
  res.end();
  return 200;
};

const handleDelete = (ctx: StoreCtx, req: IncomingMessage, res: ServerResponse, url: URL, key: string): number => {
  if (!verifyAuthHeader(req, url, ctx.keySecret, ctx.keyId)) return endStatus(res, 403);
  if (ctx.deleteFails > 0) { ctx.deleteFails -= 1; return endStatus(res, 503); }
  return endStatus(res, ctx.objects.delete(key) ? 204 : 404);
};

const handleGet = (ctx: StoreCtx, req: IncomingMessage, res: ServerResponse, url: URL, key: string): number => {
  if (!verifyPresigned(req, url, ctx.keySecret, ctx.keyId, ctx.now())) return endStatus(res, 403);
  const obj = ctx.objects.get(key);
  return obj ? sendGet(res, req, obj) : endStatus(res, 404);
};

const dispatch = (ctx: StoreCtx, req: IncomingMessage, res: ServerResponse, url: URL, key: string): Promise<number> => {
  if (req.method === 'PUT') return handlePut(ctx, req, res, url, key);
  if (req.method === 'HEAD') return Promise.resolve(handleHead(ctx, req, res, url, key));
  if (req.method === 'GET') return Promise.resolve(handleGet(ctx, req, res, url, key));
  if (req.method === 'DELETE') return Promise.resolve(handleDelete(ctx, req, res, url, key));
  return Promise.resolve(endStatus(res, 405));
};

const makeRequestHandler = (ctx: StoreCtx, requests: FakeR2Request[], corsOrigin: string) =>
  (req: IncomingMessage, res: ServerResponse) => {
    setCors(res, req, corsOrigin);
    if (req.method === 'OPTIONS') { endStatus(res, 204); return; }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const key = extractKey(url.pathname, ctx.bucket);
    if (!key) { endStatus(res, 404); return; }
    void dispatch(ctx, req, res, url, key).then((status) => {
      requests.push({ method: req.method ?? '', key, range: req.headers.range ?? null, status });
    });
  };

const buildFakeR2Handle = (ctx: StoreCtx, requests: FakeR2Request[], server: ReturnType<typeof createServer>): FakeR2 => {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const config: DiaryMediaConfig = { endpoint: url, bucket: ctx.bucket, keyId: ctx.keyId, keySecret: ctx.keySecret };
  return {
    url, config, requests, has: (k) => ctx.objects.has(k), size: () => ctx.objects.size,
    putRaw: (k, body, contentType) => { ctx.objects.set(k, { body, contentType }); },
    failNextDelete: (n) => { ctx.deleteFails = n; },
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
};

export const startFakeR2 = async (opts: {
  bucket?: string; keyId?: string; keySecret?: string; corsOrigin?: string; now?: () => number;
} = {}): Promise<FakeR2> => {
  const ctx: StoreCtx = {
    objects: new Map(), bucket: opts.bucket ?? 'diary-media-local',
    keyId: opts.keyId ?? 'fake-r2-key-id', keySecret: opts.keySecret ?? 'fake-r2-secret-value-123456',
    now: opts.now ?? (() => Date.now()), deleteFails: 0,
  };
  const requests: FakeR2Request[] = [];
  const server = createServer(makeRequestHandler(ctx, requests, opts.corsOrigin ?? '*'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return buildFakeR2Handle(ctx, requests, server);
};
