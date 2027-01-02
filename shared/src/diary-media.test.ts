import { describe, expect, it } from 'vitest';
import {
  DIARY_MAX_PHOTO_BYTES,
  DIARY_MAX_THUMB_BYTES,
  DIARY_MAX_VIDEO_SEC,
  DIARY_PHOTO_LIMIT,
  DIARY_PHOTO_MIMES,
  DIARY_VIDEO_LIMIT,
  DIARY_VIDEO_MB_LIMIT,
  DIARY_VIDEO_MIMES,
  checkDiaryMediaBatch,
  diaryMediaExt,
  formatMediaDuration,
  isAllowedDiaryMime,
} from './diary-media';

describe('diary-media constants and helpers', () => {
  it('exposes spec bounds and defaults', () => {
    expect(DIARY_PHOTO_LIMIT).toEqual({ min: 0, max: 50, default: 10 });
    expect(DIARY_VIDEO_LIMIT).toEqual({ min: 0, max: 20, default: 5 });
    expect(DIARY_VIDEO_MB_LIMIT).toEqual({ min: 10, max: 500, default: 150 });
    expect(DIARY_MAX_VIDEO_SEC).toBe(120);
    expect(DIARY_MAX_PHOTO_BYTES).toBe(4 * 1024 * 1024);
    expect(DIARY_MAX_THUMB_BYTES).toBe(120 * 1024);
    expect(DIARY_PHOTO_MIMES).toEqual(['image/jpeg', 'image/webp', 'image/png']);
    expect(DIARY_VIDEO_MIMES).toEqual(['video/mp4', 'video/quicktime', 'video/webm']);
  });

  it('validates allowed mime types and maps extensions', () => {
    expect(isAllowedDiaryMime('photo', 'image/jpeg')).toBe(true);
    expect(isAllowedDiaryMime('photo', 'image/gif')).toBe(false);
    expect(isAllowedDiaryMime('photo', 'video/mp4')).toBe(false);
    expect(isAllowedDiaryMime('video', 'video/quicktime')).toBe(true);
    expect(isAllowedDiaryMime('video', 'image/png')).toBe(false);
    expect(diaryMediaExt('photo', 'image/jpeg')).toBe('jpg');
    expect(diaryMediaExt('photo', 'image/webp')).toBe('webp');
    expect(diaryMediaExt('photo', 'image/png')).toBe('png');
    expect(diaryMediaExt('video', 'video/mp4')).toBe('mp4');
    expect(diaryMediaExt('video', 'video/quicktime')).toBe('mov');
    expect(diaryMediaExt('video', 'video/webm')).toBe('webm');
  });

  it('refuses whole over-limit batch with clear Chinese message', () => {
    expect(checkDiaryMediaBatch({ existing: 3, incoming: 7, max: 10, kind: 'photo' })).toEqual({ ok: true, left: 7 });
    expect(checkDiaryMediaBatch({ existing: 8, incoming: 3, max: 10, kind: 'photo' })).toEqual({
      ok: false,
      left: 2,
      message: '这天最多放 10 张照片，还能再加 2 张',
    });
    expect(checkDiaryMediaBatch({ existing: 5, incoming: 1, max: 5, kind: 'video' })).toEqual({
      ok: false,
      left: 0,
      message: '这天最多放 5 个视频，还能再加 0 个',
    });
    expect(checkDiaryMediaBatch({ existing: 12, incoming: 1, max: 10, kind: 'photo' })).toEqual({
      ok: false,
      left: 0,
      message: '这天最多放 10 张照片，还能再加 0 张',
    });
  });

  it('refuses uploads when max is 0 with disabled message', () => {
    expect(checkDiaryMediaBatch({ existing: 0, incoming: 1, max: 0, kind: 'photo' })).toEqual({
      ok: false,
      left: 0,
      message: '照片上传已在设置中关闭',
    });
    expect(checkDiaryMediaBatch({ existing: 2, incoming: 1, max: 0, kind: 'video' })).toEqual({
      ok: false,
      left: 0,
      message: '视频上传已在设置中关闭',
    });
  });

  it('formats durations as m:ss', () => {
    expect(formatMediaDuration(0)).toBe('0:00');
    expect(formatMediaDuration(5.4)).toBe('0:05');
    expect(formatMediaDuration(85)).toBe('1:25');
    expect(formatMediaDuration(120)).toBe('2:00');
  });
});
