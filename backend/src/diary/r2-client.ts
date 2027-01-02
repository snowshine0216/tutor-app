// Minimal Cloudflare R2 client using pure SigV4 signing and built-in fetch. Never logs secrets or signed URLs.
import { DIARY_MEDIA_PRESIGN_GET_SEC, DIARY_MEDIA_PRESIGN_PUT_SEC } from '@tutor/shared';
import type { DiaryMediaConfig } from './media-config';
import { presignR2Url, signR2Headers, type PresignResult } from './r2-sign';

type R2HeadResult =
  | { ok: true; contentLength: number; contentType: string | null }
  | { ok: false; status: number };

type R2DeleteResult = { ok: true; status: number } | { ok: false; status: number };

export type R2Client = {
  presignPut: (input: { key: string; contentType: string; contentLength: number; expiresInSec?: number }) => PresignResult;
  presignGet: (key: string, expiresInSec?: number) => string;
  headObject: (key: string) => Promise<R2HeadResult>;
  deleteObject: (key: string) => Promise<R2DeleteResult>;
};

const DEFAULT_TIMEOUT_MS = 10_000;

const parseHead = (res: Response): R2HeadResult => {
  if (!res.ok) return { ok: false, status: res.status };
  const rawLen = res.headers.get('content-length');
  const contentLength = rawLen ? Number(rawLen) : NaN;
  if (!Number.isInteger(contentLength) || contentLength < 0) return { ok: false, status: 502 };
  return { ok: true, contentLength, contentType: res.headers.get('content-type') };
};

type ClientCtx = { cfg: DiaryMediaConfig; fetchImpl: typeof fetch; timeoutMs: number; now: () => Date };

const runHead = async (ctx: ClientCtx, key: string): Promise<R2HeadResult> => {
  const req = signR2Headers(ctx.cfg, { method: 'HEAD', key, now: ctx.now() });
  const res = await ctx.fetchImpl(req.url, { method: 'HEAD', headers: req.headers, signal: AbortSignal.timeout(ctx.timeoutMs) });
  return parseHead(res);
};

const runDelete = async (ctx: ClientCtx, key: string): Promise<R2DeleteResult> => {
  const req = signR2Headers(ctx.cfg, { method: 'DELETE', key, now: ctx.now() });
  const res = await ctx.fetchImpl(req.url, { method: 'DELETE', headers: req.headers, signal: AbortSignal.timeout(ctx.timeoutMs) });
  if (res.status === 204 || res.status === 200 || res.status === 404) return { ok: true, status: res.status };
  return { ok: false, status: res.status };
};

export const createR2Client = (
  cfg: DiaryMediaConfig,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number; now?: () => Date } = {},
): R2Client => {
  const ctx: ClientCtx = {
    cfg, fetchImpl: opts.fetchImpl ?? fetch, timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, now: opts.now ?? (() => new Date()),
  };
  return {
    presignPut: (input) => presignR2Url(cfg, {
      method: 'PUT', key: input.key, contentType: input.contentType, contentLength: input.contentLength,
      expiresInSec: input.expiresInSec ?? DIARY_MEDIA_PRESIGN_PUT_SEC, now: ctx.now(),
    }),
    presignGet: (key, expiresInSec = DIARY_MEDIA_PRESIGN_GET_SEC) =>
      presignR2Url(cfg, { method: 'GET', key, expiresInSec, now: ctx.now() }).url,
    headObject: (key) => runHead(ctx, key),
    deleteObject: (key) => runDelete(ctx, key),
  };
};
