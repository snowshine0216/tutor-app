// Validation and trace keeping for optional reference photos on POST /api/practice (T158).
import { createHash } from 'node:crypto';
import type { ServerDeps } from '../figures/feature';
import type { BrainDeps } from '../brain/call';
import type { WorksheetPhoto } from '../brain/worksheet-photos';
import type { Attempt } from '../memory/attempts';
import { decodeJpeg } from '../photos/decode';
import { readPhotoBytes, validPhotoName } from '../photos/store';

export const MAX_PRACTICE_PHOTOS = 6;
// Six max 4 MB JPEGs in base64 (~33.6 MB) plus JSON overhead for questions and settings.
export const PRACTICE_BODY_LIMIT = 36 * 1024 * 1024;

type PhotoErrorCode = 'bad_photo' | 'bad_image' | 'too_many_photos';
export type PhotoRefusal = { code: PhotoErrorCode; message: string };
type PhotoCheck = { ok: true; photos: WorksheetPhoto[] } | { ok: false; bad: PhotoRefusal };

const fail = (code: PhotoErrorCode, message: string): PhotoCheck => ({ ok: false, bad: { code, message } });
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const parseEntry = (raw: unknown): { kind: 'attempt'; id: string } | { kind: 'image'; image: string } | null => {
  if (!isRecord(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length !== 1) return null;
  if (keys[0] === 'attempt' && typeof raw.attempt === 'string' && raw.attempt.trim().length > 0 && raw.attempt.length <= 100) {
    return { kind: 'attempt', id: raw.attempt };
  }
  if (keys[0] === 'image' && typeof raw.image === 'string' && raw.image.length > 0) {
    return { kind: 'image', image: raw.image };
  }
  return null;
};

const photoFilesFor = (deps: ServerDeps, ids: readonly string[]): Map<string, string> => {
  if (!ids.length) return new Map();
  const marks = ids.map(() => '?').join(',');
  const rows = deps.db.prepare(
    `SELECT attempt_id, file FROM attempt_photos WHERE origin IN ('sheet', 'parent') AND attempt_id IN (${marks})`,
  ).all(...ids) as { attempt_id: string; file: string }[];
  return new Map(rows.filter((r) => validPhotoName(r.file)).map((r) => [r.attempt_id, r.file]));
};

const checkAttemptPhoto = (
  id: string,
  subject: string,
  chosen: ReadonlySet<string>,
  byId: ReadonlyMap<string, Attempt>,
  files: ReadonlyMap<string, string>,
  dataDir: string,
): { ok: true; photo: WorksheetPhoto } | { ok: false; bad: PhotoRefusal } => {
  if (!chosen.has(id)) return { ok: false, bad: { code: 'bad_photo', message: '这张参考图片不属于选中的题目。' } };
  const row = byId.get(id);
  if (!row || row.deleted) return { ok: false, bad: { code: 'bad_photo', message: '这张参考图片对应的题目已删除或找不到。' } };
  if (row.subject !== subject) return { ok: false, bad: { code: 'bad_photo', message: '这张参考图片和选择的科目不一致。' } };
  const file = files.get(id);
  if (!file) return { ok: false, bad: { code: 'bad_photo', message: '这道题没有保存参考图片。' } };
  const found = readPhotoBytes(dataDir, file);
  if (!found) return { ok: false, bad: { code: 'bad_photo', message: '这张参考图片的文件找不到了。' } };
  return { ok: true, photo: { key: sha256(found.bytes), image: { mime: found.mime, base64: found.bytes.toString('base64') }, attemptId: id } };
};

const checkUploadedPhoto = (image: string): { ok: true; photo: WorksheetPhoto } | { ok: false; bad: PhotoRefusal } => {
  const decoded = decodeJpeg(image);
  if (!decoded.ok) return { ok: false, bad: { code: 'bad_image', message: '这张图片打不开或太大，请换一张 JPEG 图片。' } };
  return { ok: true, photo: { key: sha256(decoded.bytes), image: { mime: 'image/jpeg', base64: decoded.bytes.toString('base64') } } };
};

const resolveEntries = (
  entries: readonly ({ kind: 'attempt'; id: string } | { kind: 'image'; image: string })[],
  subject: string,
  attemptIds: readonly string[],
  attempts: readonly Attempt[],
  deps: ServerDeps,
): PhotoCheck => {
  const chosen = new Set(attemptIds);
  const byId = new Map(attempts.map((a) => [a.id, a]));
  const files = photoFilesFor(deps, entries.flatMap((e) => (e.kind === 'attempt' ? [e.id] : [])));
  return entries.reduce<PhotoCheck>((acc, entry) => {
    if (!acc.ok) return acc;
    const res = entry.kind === 'attempt'
      ? checkAttemptPhoto(entry.id, subject, chosen, byId, files, deps.config.dataDir)
      : checkUploadedPhoto(entry.image);
    return res.ok ? { ok: true, photos: [...acc.photos, res.photo] } : res;
  }, { ok: true, photos: [] });
};

export const validatePracticePhotos = (
  rawPhotos: readonly unknown[] | undefined,
  subject: string,
  attemptIds: readonly string[],
  attempts: readonly Attempt[],
  deps: ServerDeps,
): PhotoCheck => {
  if (!rawPhotos?.length) return { ok: true, photos: [] };
  if (rawPhotos.length > MAX_PRACTICE_PHOTOS) return fail('too_many_photos', '参考图片最多 6 张。');
  const parsed = rawPhotos.map(parseEntry);
  if (parsed.some((p) => p === null)) return fail('bad_photo', '参考图片格式不对，请重新选择。');
  const entries = parsed.filter((p): p is NonNullable<typeof p> => p !== null);
  return resolveEntries(entries, subject, attemptIds, attempts, deps);
};

export const keepAllSafe = (
  bd: BrainDeps,
  photos: readonly WorksheetPhoto[],
  warn: (f: object, m: string) => void,
): BrainDeps => {
  const unique = [...new Map(photos.map((p) => [p.key, p.image])).values()];
  try {
    unique.forEach((img) => { bd.keepImage?.(img); });
    return bd;
  } catch (e) {
    warn({ err: (e as Error).message }, 'keep photo failed');
    const { keepImage: _keepImage, ...withoutPhoto } = bd;
    return withoutPhoto;
  }
};
