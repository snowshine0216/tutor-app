// Pure view model and retry state machine for a worksheet page photo in 答题记录 (T127).
import type { AttemptRow } from '../api';

export const PHOTO_FAILED_TEXT = '图片暂时打不开';

type PhotoState = { attempt: number; status: 'ready' | 'failed' | 'retrying' };
type PhotoEvent = 'error' | 'retry' | 'load';
export type PhotoCellModel =
  | { kind: 'none' }
  | { kind: 'image'; src: string; alt: string; zoomLabel: string; closeLabel: string }
  | { kind: 'failed'; src: string; alt: string; message: string; retryLabel: string; retrying: boolean };

export const initialPhotoState: PhotoState = { attempt: 0, status: 'ready' };

export const nextPhotoState = (state: PhotoState, event: PhotoEvent): PhotoState => {
  if (event === 'error') return { ...state, status: 'failed' };
  if (event === 'retry') return { attempt: state.attempt + 1, status: 'retrying' };
  return { ...state, status: 'ready' };
};

// Append a changing retry parameter so the browser requests the picture again on 重试.
export const photoSrc = (url: string, attempt: number): string => {
  if (attempt <= 0) return url;
  const hashAt = url.indexOf('#');
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const hash = hashAt >= 0 ? url.slice(hashAt) : '';
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}retry=${attempt}${hash}`;
};

export const photoCell = (row: Pick<AttemptRow, 'question' | 'photo'>, state: PhotoState): PhotoCellModel => {
  const url = row.photo?.url;
  if (!url) return { kind: 'none' };
  const alt = `作业照片：${row.question}`;
  const src = photoSrc(url, state.attempt);
  if (state.status === 'ready') return { kind: 'image', src, alt, zoomLabel: `放大作业照片：${row.question}`, closeLabel: '关闭' };
  return { kind: 'failed', src, alt, message: PHOTO_FAILED_TEXT, retryLabel: `重试作业照片：${row.question}`, retrying: state.status === 'retrying' };
};
