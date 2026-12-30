// Validation and trace keeping for optional reference photos on POST /api/practice (T158).
import { createHash } from 'node:crypto';
import type { ServerDeps } from '../figures/feature';
import type { BrainDeps } from '../brain/call';
import type { WorksheetPhoto } from '../brain/worksheet-photos';
import type { Attempt } from '../memory/attempts';
import { decodeJpeg } from '../photos/decode';
import { readPhotoBytes, validPhotoName } from '../photos/store';

const MAX_PRACTICE_PHOTOS = 6;
// Six max 4 MB JPEGs in base64 (~33.6 MB) plus JSON overhead for questions and settings.
export const PRACTICE_BODY_LIMIT = 36 * 1024 * 1024;

type PhotoErrorCode = 'bad_photo' | 'bad_image' | 'too_many_photos';
type PhotoRefusal = { code: PhotoErrorCode; message: string };
type PhotoCheck = { ok: true; photos: WorksheetPhoto[] } | { ok: false; bad: PhotoRefusal };

const fail = (code: PhotoErrorCode, message: string): PhotoCheck => ({ ok: false, bad: { code, message } });
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

type ParsedEntry =
  | { kind: 'attempt'; id: string }
  | { kind: 'file'; file: string }
  | { kind: 'image'; image: string };

const parseEntry = (raw: unknown): ParsedEntry | null => {
  if (!isRecord(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length !== 1) return null;
  if (keys[0] === 'attempt' && typeof raw.attempt === 'string' && raw.attempt.trim().length > 0 && raw.attempt.length <= 100) {
    return { kind: 'attempt', id: raw.attempt };
  }
  if (keys[0] === 'file' && typeof raw.file === 'string' && validPhotoName(raw.file)) {
    return { kind: 'file', file: raw.file };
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

const matchingIdsForFile = (
  file: string,
  subject: string,
  chosen: ReadonlySet<string>,
  byId: ReadonlyMap<string, Attempt>,
  files: ReadonlyMap<string, string>,
): string[] =>
  [...chosen].filter((id) => {
    const row = byId.get(id);
    return Boolean(row && !row.deleted && row.subject === subject && files.get(id) === file);
  });

const checkFilePhoto = (
  file: string,
  subject: string,
  chosen: ReadonlySet<string>,
  byId: ReadonlyMap<string, Attempt>,
  files: ReadonlyMap<string, string>,
  dataDir: string,
): { ok: true; photo: WorksheetPhoto } | { ok: false; bad: PhotoRefusal } => {
  const attemptIds = matchingIdsForFile(file, subject, chosen, byId, files);
  if (!attemptIds.length) return { ok: false, bad: { code: 'bad_photo', message: '这张参考图片不属于选中的题目，或图片已更换或删除。' } };
  const found = readPhotoBytes(dataDir, file);
  if (!found) return { ok: false, bad: { code: 'bad_photo', message: '这张参考图片的文件找不到了。' } };
  return { ok: true, photo: { key: sha256(found.bytes), image: { mime: found.mime, base64: found.bytes.toString('base64') }, attemptIds } };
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
  return checkFilePhoto(file, subject, chosen, byId, files, dataDir);
};

const checkUploadedPhoto = (image: string): { ok: true; photo: WorksheetPhoto } | { ok: false; bad: PhotoRefusal } => {
  const decoded = decodeJpeg(image);
  if (!decoded.ok) return { ok: false, bad: { code: 'bad_image', message: '这张图片打不开或太大，请换一张 JPEG 图片。' } };
  return { ok: true, photo: { key: sha256(decoded.bytes), image: { mime: 'image/jpeg', base64: decoded.bytes.toString('base64') } } };
};

const exceedsLimit = (entries: readonly ParsedEntry[], files: ReadonlyMap<string, string>): boolean => {
  const savedFiles = new Set(entries.flatMap((e) => (e.kind === 'file' ? [e.file] : e.kind === 'attempt' && files.get(e.id) ? [files.get(e.id)!] : [])));
  const uploadCount = entries.filter((e) => e.kind === 'image').length;
  return savedFiles.size + uploadCount > MAX_PRACTICE_PHOTOS;
};

const resolveOne = (
  entry: ParsedEntry,
  subject: string,
  chosen: ReadonlySet<string>,
  byId: ReadonlyMap<string, Attempt>,
  files: ReadonlyMap<string, string>,
  dataDir: string,
) => {
  if (entry.kind === 'file') return checkFilePhoto(entry.file, subject, chosen, byId, files, dataDir);
  if (entry.kind === 'attempt') return checkAttemptPhoto(entry.id, subject, chosen, byId, files, dataDir);
  return checkUploadedPhoto(entry.image);
};

const mergePhotos = (photos: readonly WorksheetPhoto[]): WorksheetPhoto[] =>
  photos.reduce<WorksheetPhoto[]>((acc, p) => {
    const idx = acc.findIndex((x) => x.key === p.key && Boolean(x.attemptIds?.length) === Boolean(p.attemptIds?.length));
    if (idx < 0 || !p.attemptIds?.length) return [...acc, p];
    const merged = [...new Set([...(acc[idx].attemptIds ?? []), ...p.attemptIds])];
    return acc.map((x, i) => (i === idx ? { ...x, attemptIds: merged } : x));
  }, []);

const resolveEntries = (
  entries: readonly ParsedEntry[],
  subject: string,
  attemptIds: readonly string[],
  attempts: readonly Attempt[],
  deps: ServerDeps,
): PhotoCheck => {
  const chosen = new Set(attemptIds);
  const byId = new Map(attempts.map((a) => [a.id, a]));
  const files = photoFilesFor(deps, [...chosen]);
  if (exceedsLimit(entries, files)) return fail('too_many_photos', '参考图片最多 6 张。');
  const resolved = entries.reduce<PhotoCheck>((acc, entry) => {
    if (!acc.ok) return acc;
    const res = resolveOne(entry, subject, chosen, byId, files, deps.config.dataDir);
    return res.ok ? { ok: true, photos: [...acc.photos, res.photo] } : res;
  }, { ok: true, photos: [] });
  return resolved.ok ? { ok: true, photos: mergePhotos(resolved.photos) } : resolved;
};

export const validatePracticePhotos = (
  rawPhotos: readonly unknown[] | undefined,
  subject: string,
  attemptIds: readonly string[],
  attempts: readonly Attempt[],
  deps: ServerDeps,
): PhotoCheck => {
  if (!rawPhotos?.length) return { ok: true, photos: [] };
  const parsed = rawPhotos.map(parseEntry);
  if (parsed.some((p) => p === null)) return fail('bad_photo', '参考图片格式不对，请重新选择。');
  const entries = parsed.filter((p): p is ParsedEntry => p !== null);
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
