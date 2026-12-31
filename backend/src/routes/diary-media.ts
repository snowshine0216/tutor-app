// REST routes for diary photos & videos backed by private Cloudflare R2 (docs/SPEC-diary-media-r2.md §6).
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  DIARY_MAX_THUMB_BYTES, DIARY_MAX_VIDEO_SEC, DIARY_MEDIA_MAX_BATCH_DELETE,
  DIARY_MEDIA_MB, DIARY_MEDIA_PENDING_TTL_MS, DIARY_MEDIA_PRESIGN_GET_SEC, DIARY_MEDIA_PRESIGN_PUT_SEC,
  diaryMediaMaxBytes, isAllowedDiaryMime, type DiaryMediaItem, type DiaryMediaKind,
} from '@tutor/shared';
import type { AppDeps } from '../deps';
import { loadSettings } from '../settings/repo';
import { isDay } from '../tasks/days';
import { commitSlot, countUsedSlots, getMediaRow, listReadyForDay, markDeleting, reserveSlot, type DiaryMediaRow } from '../diary/media-store';
import { deleteRowObjects } from '../diary/media-sweep';
import { createR2Client, type R2Client } from '../diary/r2-client';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const presignSchema = z.object({
  kind: z.enum(['photo', 'video']),
  mime: z.string().min(1).max(64),
  bytes: z.number().int().min(1),
  durationSec: z.number().gt(0).max(DIARY_MAX_VIDEO_SEC).optional(),
  thumbBytes: z.number().int().min(1).max(DIARY_MAX_THUMB_BYTES).optional(),
}).strict();

const batchDeleteSchema = z.object({
  ids: z.array(z.string().regex(UUID_RE)).min(1).max(DIARY_MEDIA_MAX_BATCH_DELETE),
}).strict();

const bad = (reply: FastifyReply, body: Record<string, unknown> = { code: 'bad_request' }) => reply.code(400).send(body);
const disabled = (reply: FastifyReply) => reply.code(503).send({ code: 'diary_media_disabled' });

const toItem = (row: DiaryMediaRow, r2: R2Client): DiaryMediaItem => ({
  id: row.id, day: row.day, kind: row.kind, mime: row.mime, bytes: row.bytes,
  durationSec: row.duration_sec, created: row.created,
  thumbUrl: row.thumb_key ? r2.presignGet(row.thumb_key, DIARY_MEDIA_PRESIGN_GET_SEC) : null,
  url: r2.presignGet(row.object_key, DIARY_MEDIA_PRESIGN_GET_SEC),
});

const limitsOf = (s: { diaryMaxPhotos: number; diaryMaxVideos: number; diaryMaxVideoMb: number }) => ({
  photos: s.diaryMaxPhotos, videos: s.diaryMaxVideos,
  maxVideoSec: DIARY_MAX_VIDEO_SEC, maxVideoBytes: s.diaryMaxVideoMb * DIARY_MEDIA_MB,
});

const maxForKind = (kind: DiaryMediaKind, s: { diaryMaxPhotos: number; diaryMaxVideos: number }) =>
  kind === 'photo' ? s.diaryMaxPhotos : s.diaryMaxVideos;

const verifyUploaded = async (r2: R2Client, row: DiaryMediaRow, maxBytes: number): Promise<boolean> => {
  const head = await r2.headObject(row.object_key);
  if (!head.ok || head.contentLength !== row.bytes || head.contentLength > maxBytes) return false;
  if (!row.thumb_key) return true;
  const thumb = await r2.headObject(row.thumb_key);
  return thumb.ok && thumb.contentLength >= 1 && thumb.contentLength <= DIARY_MAX_THUMB_BYTES;
};

const validatePresign = (body: z.infer<typeof presignSchema>, maxVideoMb: number): Record<string, unknown> | null => {
  if (!isAllowedDiaryMime(body.kind, body.mime)) return { code: 'bad_request' };
  if (body.kind === 'video' && body.durationSec === undefined) return { code: 'bad_request' };
  if (body.kind === 'photo' && body.durationSec !== undefined) return { code: 'bad_request' };
  const maxBytes = diaryMediaMaxBytes(body.kind, maxVideoMb);
  if (body.bytes > maxBytes) return { code: 'file_too_large', maxBytes };
  return null;
};

const presignResponse = (row: DiaryMediaRow, thumbBytes: number | undefined, r2: R2Client) => {
  const main = r2.presignPut({ key: row.object_key, contentType: row.mime, contentLength: row.bytes });
  const thumb = row.thumb_key && thumbBytes
    ? r2.presignPut({ key: row.thumb_key, contentType: 'image/jpeg', contentLength: thumbBytes })
    : undefined;
  return {
    id: row.id, uploadUrl: main.url, uploadHeaders: main.headers,
    ...(thumb ? { thumbUploadUrl: thumb.url, thumbUploadHeaders: thumb.headers } : {}),
    expiresInSec: DIARY_MEDIA_PRESIGN_PUT_SEC,
  };
};

const deleteIds = async (app: FastifyInstance, deps: AppDeps, r2: R2Client, day: string, ids: readonly string[]) => {
  const rows = markDeleting(deps.db, day, ids);
  const logWarn = (f: Record<string, unknown>, m: string) => app.log.warn(f, m);
  await Promise.all(rows.map((row) => deleteRowObjects(deps.db, r2, row, { logWarn })));
  return { deleted: rows.map((r) => r.id) };
};

type RouteCtx = { app: FastifyInstance; deps: AppDeps; r2: R2Client | undefined };

const handleList = async (ctx: RouteCtx, day: string, reply: FastifyReply) => {
  if (!ctx.r2) return disabled(reply);
  if (!isDay(day)) return bad(reply);
  const settings = loadSettings(ctx.deps.db, ctx.deps.gradePacks);
  const items = listReadyForDay(ctx.deps.db, day).map((row) => toItem(row, ctx.r2!));
  const used = { photos: countUsedSlots(ctx.deps.db, day, 'photo'), videos: countUsedSlots(ctx.deps.db, day, 'video') };
  return { enabled: true, limits: limitsOf(settings), used, items };
};

const handlePresign = async (ctx: RouteCtx, day: string, body: unknown, reply: FastifyReply) => {
  if (!ctx.r2) return disabled(reply);
  if (!isDay(day)) return bad(reply);
  const parsed = presignSchema.safeParse(body);
  if (!parsed.success) return bad(reply);
  const settings = loadSettings(ctx.deps.db, ctx.deps.gradePacks);
  const invalid = validatePresign(parsed.data, settings.diaryMaxVideoMb);
  if (invalid) return bad(reply, invalid);
  const res = reserveSlot(ctx.deps.db, {
    day, kind: parsed.data.kind, mime: parsed.data.mime, bytes: parsed.data.bytes,
    durationSec: parsed.data.durationSec, hasThumb: Boolean(parsed.data.thumbBytes), max: maxForKind(parsed.data.kind, settings),
  });
  return res.ok ? presignResponse(res.row, parsed.data.thumbBytes, ctx.r2) : reply.code(409).send({ code: res.code, kind: res.kind, max: res.max });
};

const handleCommit = async (ctx: RouteCtx, day: string, id: string, reply: FastifyReply) => {
  if (!ctx.r2) return disabled(reply);
  if (!isDay(day) || !UUID_RE.test(id)) return bad(reply);
  const row = getMediaRow(ctx.deps.db, day, id);
  if (!row || row.status !== 'pending' || row.created <= Date.now() - DIARY_MEDIA_PENDING_TTL_MS) {
    return reply.code(409).send({ code: 'upload_incomplete' });
  }
  const settings = loadSettings(ctx.deps.db, ctx.deps.gradePacks);
  const ok = await verifyUploaded(ctx.r2, row, diaryMediaMaxBytes(row.kind, settings.diaryMaxVideoMb));
  const committed = ok ? commitSlot(ctx.deps.db, day, id) : undefined;
  return committed ? { item: toItem(committed, ctx.r2) } : reply.code(409).send({ code: 'upload_incomplete' });
};

const handleDeleteOne = async (ctx: RouteCtx, day: string, id: string, reply: FastifyReply) => {
  if (!ctx.r2) return disabled(reply);
  if (!isDay(day) || !UUID_RE.test(id)) return bad(reply);
  return deleteIds(ctx.app, ctx.deps, ctx.r2, day, [id]);
};

const handleDeleteBatch = async (ctx: RouteCtx, day: string, body: unknown, reply: FastifyReply) => {
  if (!ctx.r2) return disabled(reply);
  if (!isDay(day)) return bad(reply);
  const parsed = batchDeleteSchema.safeParse(body);
  if (!parsed.success) return bad(reply);
  return deleteIds(ctx.app, ctx.deps, ctx.r2, day, parsed.data.ids);
};

export const diaryMediaRoutes = (app: FastifyInstance, deps: AppDeps, injectedR2?: R2Client): R2Client | undefined => {
  const r2 = injectedR2 ?? (deps.config.diaryMedia ? createR2Client(deps.config.diaryMedia) : undefined);
  const ctx: RouteCtx = { app, deps, r2 };
  app.get<{ Params: { day: string } }>('/api/diary/:day/media', (req, reply) => handleList(ctx, req.params.day, reply));
  app.post<{ Params: { day: string } }>('/api/diary/:day/media/presign', (req, reply) => handlePresign(ctx, req.params.day, req.body, reply));
  app.post<{ Params: { day: string; id: string } }>('/api/diary/:day/media/:id/commit', (req, reply) => handleCommit(ctx, req.params.day, req.params.id, reply));
  app.delete<{ Params: { day: string; id: string } }>('/api/diary/:day/media/:id', (req, reply) => handleDeleteOne(ctx, req.params.day, req.params.id, reply));
  app.post<{ Params: { day: string } }>('/api/diary/:day/media/delete', (req, reply) => handleDeleteBatch(ctx, req.params.day, req.body, reply));
  return r2;
};
