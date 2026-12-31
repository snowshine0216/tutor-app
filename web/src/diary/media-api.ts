// API client for diary photos & videos and XHR direct upload to presigned R2 URLs.
import type { DiaryMediaItem, DiaryMediaKind, DiaryMediaLimits } from '@tutor/shared';
import { ApiError, call, post } from '../api';

type DayMediaData = { enabled: true; limits: DiaryMediaLimits; used?: { photos: number; videos: number }; items: DiaryMediaItem[] };

type PresignResponse = {
  id: string;
  uploadUrl: string;
  uploadHeaders: Record<string, string>;
  thumbUploadUrl?: string;
  thumbUploadHeaders?: Record<string, string>;
  expiresInSec: number;
};

export const fetchDayMedia = (day: string, signal?: AbortSignal) =>
  call<DayMediaData>(`/api/diary/${encodeURIComponent(day)}/media`, signal ? { signal } : undefined);

export const presignMedia = (day: string, body: {
  kind: DiaryMediaKind; mime: string; bytes: number; durationSec?: number; thumbBytes?: number;
}, signal?: AbortSignal) => post<PresignResponse>(`/api/diary/${encodeURIComponent(day)}/media/presign`, body, signal);

export const commitMedia = (day: string, id: string, signal?: AbortSignal) =>
  post<{ item: DiaryMediaItem }>(`/api/diary/${encodeURIComponent(day)}/media/${encodeURIComponent(id)}/commit`, {}, signal);

export const deleteMediaOne = (day: string, id: string) =>
  call<{ deleted: string[] }>(`/api/diary/${encodeURIComponent(day)}/media/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const deleteMediaBatch = (day: string, ids: readonly string[]) =>
  post<{ deleted: string[] }>(`/api/diary/${encodeURIComponent(day)}/media/delete`, { ids });

const bindXhrHandlers = (
  xhr: XMLHttpRequest, cleanup: () => void,
  resolve: () => void, reject: (err: Error) => void,
) => {
  xhr.onload = () => {
    cleanup();
    if (xhr.status >= 200 && xhr.status < 300) resolve();
    else reject(new Error(`上传失败（${xhr.status}）`));
  };
  xhr.onerror = () => { cleanup(); reject(new Error('上传网络失败，请检查连接或稍后再试')); };
  xhr.onabort = () => { cleanup(); reject(new DOMException('Upload cancelled', 'AbortError')); };
};

export const uploadToPresignedUrl = (
  url: string,
  headers: Readonly<Record<string, string>>,
  blob: Blob,
  opts: { onProgress?: (pct: number) => void; signal?: AbortSignal } = {},
): Promise<void> => {
  if (opts.signal?.aborted) return Promise.reject(new DOMException('Upload cancelled', 'AbortError'));
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    xhr.open('PUT', url, true);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) opts.onProgress?.(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
    };
    bindXhrHandlers(xhr, () => opts.signal?.removeEventListener('abort', onAbort), resolve, reject);
    xhr.send(blob);
  });
};

export const mediaErrorMessage = (err: unknown): string => {
  if (err instanceof ApiError) {
    if (err.body.code === 'limit_reached') return '今天的数量已满，请先删掉一些再加';
    if (err.body.code === 'file_too_large') return '文件太大，超过了当前上限';
    if (err.body.code === 'upload_incomplete') return '上传没有完成，请再试一次';
    return '操作失败，请稍后再试';
  }
  return err instanceof Error ? err.message : '操作失败，请稍后再试';
};
