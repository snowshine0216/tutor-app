// Pure state and helpers for optional reference photos in 生成练习单 (T158).
import { ApiError, type AttemptRow, type PracticePhoto, type SettingsResponse } from '../api';
import type { Photo } from '../photo';

export const MAX_WORKSHEET_PHOTOS = 6;
export const PHOTO_READ_ERROR = '这张照片打不开，换一张试试。';
export const PHOTO_LIMIT_TEXT = '最多 6 张。';
export const PHOTOS_LOST_ERROR = '图片没有带过来，请重新选择。';

export type SavedPhotoGroup = { url: string; attemptId: string; labels: string[] };
export type UploadedWorksheetPhoto = { id: string; dataUrl: string; base64: string };
export type KeptPracticePhotos = { token: string; photos: PracticePhoto[] } | null;

export type WorksheetDraftOptions = {
  includeSummary: boolean; includeHints: boolean; includeExamples: boolean;
  usePitfalls: boolean; useMistakes: boolean; useMethods: boolean;
};

export type WorksheetDraft = {
  selected: AttemptRow[];
  count: number;
  difficulty: 'basic' | 'medium' | 'challenge' | 'progressive';
  requirements: string;
  options: WorksheetDraftOptions;
  tickedUrls: string[];
  uploads: UploadedWorksheetPhoto[];
};

const PHOTO_ERROR_CODES = new Set(['bad_photo', 'bad_image', 'too_many_photos']);

const excerpt = (text: string): string => {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > 24 ? `${clean.slice(0, 24)}…` : clean;
};

export const groupSavedPhotos = (rows: readonly AttemptRow[]): SavedPhotoGroup[] =>
  rows.reduce<SavedPhotoGroup[]>((groups, row) => {
    const url = row.photo?.url;
    if (!url) return groups;
    const label = excerpt(row.question);
    const existing = groups.find((g) => g.url === url);
    if (!existing) return [...groups, { url, attemptId: row.id, labels: [label] }];
    const labels = existing.labels.includes(label) ? existing.labels : [...existing.labels, label];
    return groups.map((g) => (g.url === url ? { ...g, labels } : g));
  }, []);

export const buildPracticePhotos = (
  groups: readonly SavedPhotoGroup[],
  tickedUrls: readonly string[],
  uploads: readonly UploadedWorksheetPhoto[],
): PracticePhoto[] => {
  const ticked = new Set(tickedUrls);
  const fromSaved = groups.filter((g) => ticked.has(g.url)).map((g) => ({ attempt: g.attemptId }));
  const fromUploads = uploads.map((u) => ({ image: u.base64 }));
  return [...fromSaved, ...fromUploads];
};

type UploadResult = { added: UploadedWorksheetPhoto[]; failed: boolean; hitLimit: boolean };

export const addUploadFiles = async (
  files: readonly File[],
  remaining: number,
  shrink: (f: File) => Promise<Photo>,
  nextId: () => string,
): Promise<UploadResult> => {
  const room = Math.max(0, remaining);
  const take = files.slice(0, room);
  const settled = await Promise.all(take.map(async (file) => {
    try {
      const p = await shrink(file);
      return { ok: true as const, item: { id: nextId(), dataUrl: p.dataUrl, base64: p.base64 } };
    } catch {
      return { ok: false as const };
    }
  }));
  const added = settled.flatMap((r) => (r.ok ? [r.item] : []));
  const failed = settled.some((r) => !r.ok);
  return { added, failed, hitLimit: files.length > room || added.length >= room };
};

export const gradingModelName = (res: SettingsResponse): string => {
  const id = res.settings.grading.provider;
  const info = res.models.find((m) => m.id === id);
  return info?.label || info?.model || id;
};

export const photoModelNotice = (name: string): string =>
  `会用看图的模型（${name}）来出题。`;

export const isPhotoApiError = (e: unknown): boolean =>
  e instanceof ApiError && e.status === 400 && Boolean(e.body.code && PHOTO_ERROR_CODES.has(e.body.code));

export const practiceErrorMessage = (e: unknown, fallback: string): string => {
  if (e instanceof ApiError && e.status === 400 && e.body.message) return e.body.message;
  if (e instanceof ApiError && e.status === 503 && e.body.missing) return `${fallback}（家长：在 .env 里设置 ${e.body.missing}）`;
  return fallback;
};

export const resolvePracticePhotos = (
  token: string | undefined,
  kept: KeptPracticePhotos,
): { ok: true; photos: PracticePhoto[] } | { ok: false; message: string } => {
  if (!token) return { ok: true, photos: [] };
  if (!kept || kept.token !== token) return { ok: false, message: PHOTOS_LOST_ERROR };
  return { ok: true, photos: kept.photos };
};

export const draftMatchesMistakes = (draft: WorksheetDraft | null | undefined, rows: readonly AttemptRow[]): boolean =>
  Boolean(draft && draft.selected.length === rows.length && draft.selected.every((d, i) => d.id === rows[i]?.id));
