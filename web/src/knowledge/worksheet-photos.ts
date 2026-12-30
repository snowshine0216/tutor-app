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

type WorksheetDraftOptions = {
  includeSummary: boolean; includeHints: boolean; includeExamples: boolean;
  usePitfalls: boolean; useMistakes: boolean; useMethods: boolean;
};

export type WorksheetDraft = {
  draftId?: string;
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

export const photoFileOf = (url: string): string => {
  const m = /\/api\/photos\/([^/?#]+)/.exec(url);
  return m ? decodeURIComponent(m[1]) : url;
};

export const nextTickedUrl = (prev: readonly string[], url: string, uploadCount: number): string[] =>
  (prev.includes(url) ? prev.filter((u) => u !== url) : prev.length + uploadCount >= MAX_WORKSHEET_PHOTOS ? [...prev] : [...prev, url]);

export const pruneTickedUrls = (tickedUrls: readonly string[], groups: readonly SavedPhotoGroup[]): string[] => {
  const live = new Set(groups.map((g) => g.url));
  return tickedUrls.filter((u) => live.has(u));
};

export const buildPracticePhotos = (
  groups: readonly SavedPhotoGroup[],
  tickedUrls: readonly string[],
  uploads: readonly UploadedWorksheetPhoto[],
): PracticePhoto[] => {
  const ticked = new Set(tickedUrls);
  const fromSaved = groups.filter((g) => ticked.has(g.url)).map((g) => ({ file: photoFileOf(g.url) }));
  const fromUploads = uploads.map((u) => ({ image: u.base64 }));
  return [...fromSaved, ...fromUploads];
};

type UploadResult = {
  added: UploadedWorksheetPhoto[];
  failed: boolean;
  hitLimit: boolean;
  brokenCount: number;
  overLimitCount: number;
};

export const addUploadFiles = async (
  files: readonly File[],
  remaining: number,
  shrink: (f: File) => Promise<Photo>,
  nextId: () => string,
): Promise<UploadResult> => {
  const room = Math.max(0, remaining);
  const settled = await Promise.all(files.map(async (file) => {
    try {
      const p = await shrink(file);
      return { ok: true as const, item: { id: nextId(), dataUrl: p.dataUrl, base64: p.base64 } };
    } catch {
      return { ok: false as const };
    }
  }));
  const good = settled.flatMap((r) => (r.ok ? [r.item] : []));
  const brokenCount = settled.length - good.length;
  const added = good.slice(0, room);
  const overLimitCount = Math.max(0, good.length - room);
  return { added, failed: brokenCount > 0, hitLimit: overLimitCount > 0, brokenCount, overLimitCount };
};

export const uploadSummaryMessage = (res: Pick<UploadResult, 'brokenCount' | 'overLimitCount'>): string => {
  const parts = [
    res.brokenCount > 0 ? `${res.brokenCount} 张打不开` : '',
    res.overLimitCount > 0 ? `${res.overLimitCount} 张超过 6 张` : '',
  ].filter(Boolean);
  return parts.length ? `有 ${parts.join('，')}，没有加入。` : '';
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

const rowKey = (r: AttemptRow) => [
  r.id, r.subject, r.day, r.skill, r.question, r.student, r.correct, r.right, r.err, r.added ?? '', r.photo?.url ?? '',
];

const draftKey = (d: WorksheetDraft): string => JSON.stringify({
  draftId: d.draftId ?? '',
  selected: d.selected.map(rowKey),
  count: d.count,
  difficulty: d.difficulty,
  requirements: d.requirements,
  options: d.options,
  tickedUrls: d.tickedUrls,
  uploads: d.uploads.map((u) => u.id),
});

export const shouldClearDraft = (current: WorksheetDraft | null, sent: WorksheetDraft | string | undefined): boolean => {
  if (!current || !sent) return false;
  if (typeof sent === 'string') return current.draftId === sent;
  return Boolean(sent.draftId) && draftKey(current) === draftKey(sent);
};

export const applyWorksheetUploads = (
  cur: WorksheetDraft | null,
  startedId: string,
  added: readonly UploadedWorksheetPhoto[],
): { next: WorksheetDraft | null; applied: boolean } => {
  if (!cur || cur.draftId !== startedId) return { next: cur, applied: false };
  return { next: added.length ? { ...cur, uploads: [...cur.uploads, ...added] } : cur, applied: true };
};

export const removeIdsFromDraft = (draft: WorksheetDraft, deletedIds: ReadonlySet<string>): WorksheetDraft => {
  const selected = draft.selected.filter((r) => !deletedIds.has(r.id));
  if (selected.length === draft.selected.length) return draft;
  const tickedUrls = pruneTickedUrls(draft.tickedUrls, groupSavedPhotos(selected));
  return { ...draft, selected, tickedUrls };
};

const RAW_BASE64_RUN = /[A-Za-z0-9+/]{120,}={0,2}/;

export const hasEmbeddedImage = (state: unknown, knownBase64: readonly string[] = []): boolean => {
  const raw = JSON.stringify(state ?? null);
  if (!raw) return false;
  if (raw.includes('data:image')) return true;
  if (RAW_BASE64_RUN.test(raw)) return true;
  return knownBase64.some((b) => b.length >= 32 && raw.includes(b.slice(0, 48)));
};

export const incReading = (map: Readonly<Record<string, number>>, draftId: string): Record<string, number> => ({
  ...map, [draftId]: (map[draftId] ?? 0) + 1,
});

export const decReading = (map: Readonly<Record<string, number>>, draftId: string): Record<string, number> => {
  const next = (map[draftId] ?? 0) - 1;
  if (next > 0) return { ...map, [draftId]: next };
  const { [draftId]: _drop, ...rest } = map;
  return rest;
};

export const isDraftReading = (map: Readonly<Record<string, number>>, draftId: string | undefined): boolean =>
  Boolean(draftId && (map[draftId] ?? 0) > 0);
