// Shared limits, MIME rules, types, and batch validation for diary photos & videos (docs/SPEC-diary-media-r2.md).

export const DIARY_PHOTO_LIMIT = { min: 0, max: 50, default: 10 } as const;
export const DIARY_VIDEO_LIMIT = { min: 0, max: 20, default: 5 } as const;
export const DIARY_VIDEO_MB_LIMIT = { min: 10, max: 500, default: 150 } as const;

export const DIARY_MAX_VIDEO_SEC = 120;
export const DIARY_MAX_PHOTO_BYTES = 4 * 1024 * 1024;
export const DIARY_MAX_THUMB_BYTES = 120 * 1024;
export const DIARY_MEDIA_MB = 1024 * 1024;
export const DIARY_MEDIA_MAX_BATCH_DELETE = 15;
export const DIARY_MEDIA_PENDING_TTL_MS = 30 * 60_000;
export const DIARY_MEDIA_PRESIGN_PUT_SEC = 600;
export const DIARY_MEDIA_PRESIGN_GET_SEC = 900;

export const DIARY_PHOTO_MIMES = ['image/jpeg', 'image/webp', 'image/png'] as const;
export const DIARY_VIDEO_MIMES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;

export type DiaryMediaKind = 'photo' | 'video';

export type DiaryMediaLimits = {
  photos: number;
  videos: number;
  maxVideoSec: number;
  maxVideoBytes: number;
};

export type DiaryMediaItem = {
  id: string;
  day: string;
  kind: DiaryMediaKind;
  mime: string;
  bytes: number;
  durationSec: number | null;
  created: number;
  thumbUrl: string | null;
  url: string;
};

export type DiaryMediaListResponse =
  | { enabled: true; limits: DiaryMediaLimits; items: DiaryMediaItem[] }
  | { enabled: false; items: [] };

export type DiaryMediaBatchResult =
  | { ok: true; left: number }
  | { ok: false; left: number; message: string };

const EXT_BY_MIME: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/png': 'png',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

const PHOTO_MIME_SET = new Set<string>(DIARY_PHOTO_MIMES);
const VIDEO_MIME_SET = new Set<string>(DIARY_VIDEO_MIMES);

export const isAllowedDiaryMime = (kind: DiaryMediaKind, mime: string): boolean =>
  kind === 'photo' ? PHOTO_MIME_SET.has(mime) : VIDEO_MIME_SET.has(mime);

export const diaryMediaExt = (kind: DiaryMediaKind, mime: string): string | undefined =>
  isAllowedDiaryMime(kind, mime) ? EXT_BY_MIME[mime] : undefined;

export const diaryMediaMaxBytes = (kind: DiaryMediaKind, maxVideoMb: number): number =>
  kind === 'photo' ? DIARY_MAX_PHOTO_BYTES : maxVideoMb * DIARY_MEDIA_MB;

export const diaryMediaDisabledMessage = (kind: DiaryMediaKind): string =>
  kind === 'photo' ? '照片上传已在设置中关闭' : '视频上传已在设置中关闭';

export const checkDiaryMediaBatch = (input: {
  existing: number;
  incoming: number;
  max: number;
  kind: DiaryMediaKind;
}): DiaryMediaBatchResult => {
  if (input.max <= 0) return { ok: false, left: 0, message: diaryMediaDisabledMessage(input.kind) };
  const left = Math.max(0, input.max - input.existing);
  if (input.incoming <= left) return { ok: true, left };
  const label = input.kind === 'photo' ? '张照片' : '个视频';
  const unit = input.kind === 'photo' ? '张' : '个';
  return { ok: false, left, message: `这天最多放 ${input.max} ${label}，还能再加 ${left} ${unit}` };
};

export const formatMediaDuration = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = String(total % 60).padStart(2, '0');
  return `${mins}:${secs}`;
};
