import { expect, it } from 'vitest';
import { classifyDeleteError, classifyUploadError, isPhotoBusy, isTaskPhotoBusy, PHOTO_MSG, withTaskPhotos } from './photo-state';
import { day, task } from './fixtures.test-helper';
import { summary } from './view';
import type { Week } from './api';

it('classifies upload errors according to T163 wording and reload rules', () => {
  expect(classifyUploadError(0)).toEqual({ message: PHOTO_MSG.saveFailed, reload: false, missing: false });
  expect(classifyUploadError(500)).toEqual({ message: PHOTO_MSG.saveFailed, reload: false, missing: false });
  expect(classifyUploadError(502)).toEqual({ message: PHOTO_MSG.saveFailed, reload: false, missing: false });
  expect(classifyUploadError(404, 'not_found')).toEqual({ message: PHOTO_MSG.missing, reload: true, missing: true });
  expect(classifyUploadError(409, 'not_on_day')).toEqual({ message: PHOTO_MSG.missing, reload: true, missing: true });
  expect(classifyUploadError(409, 'too_many_photos')).toEqual({ message: PHOTO_MSG.tooMany, reload: true, missing: false });
});

it('classifies delete failures with already-deleted photo as deleted and missing task as missing', () => {
  expect(classifyDeleteError(500)).toEqual({ deleted: false, message: PHOTO_MSG.removeFailed, reload: false, missing: false });
  expect(classifyDeleteError(0)).toEqual({ deleted: false, message: PHOTO_MSG.removeFailed, reload: false, missing: false });
  expect(classifyDeleteError(404, 'photo_not_found')).toEqual({ deleted: true, message: undefined, reload: true, missing: false });
  expect(classifyDeleteError(404, 'not_found')).toEqual({ deleted: false, message: PHOTO_MSG.missing, reload: true, missing: true });
  expect(classifyDeleteError(404, 'not_on_day')).toEqual({ deleted: false, message: PHOTO_MSG.missing, reload: true, missing: true });
  expect(classifyDeleteError(409, 'not_on_day')).toEqual({ deleted: false, message: PHOTO_MSG.missing, reload: true, missing: true });
});

it('replaces only photos on the matching task and day', () => {
  const other = { ...task, id: 'two', photos: [{ name: 'keep.jpg', url: '/api/photos/keep.jpg' }] };
  const nextDay = '2026-12-29';
  const week: Week = {
    days: [
      { day, tasks: [{ ...task, note: '保留', done: true, minutes: 20, difficulty: 'hard' }, other] },
      { day: nextDay, tasks: [{ ...task, photos: [{ name: 'next.jpg', url: '/api/photos/next.jpg' }] }] },
    ],
  };
  const added = [{ name: 'a.jpg', url: '/api/photos/a.jpg' }];
  const updated = withTaskPhotos(week, day, task.id, added);
  expect(updated.days[0]?.tasks[0]).toEqual({ ...task, note: '保留', done: true, minutes: 20, difficulty: 'hard', photos: added });
  expect(updated.days[0]?.tasks[1]).toEqual(other);
  expect(updated.days[1]?.tasks[0]?.photos).toEqual([{ name: 'next.jpg', url: '/api/photos/next.jpg' }]);
});

it('detects busy photo operations per task and across days', () => {
  expect(isPhotoBusy(undefined)).toBe(false);
  expect(isPhotoBusy({ error: true, message: PHOTO_MSG.saveFailed })).toBe(false);
  expect(isPhotoBusy({ busy: 'saving', message: PHOTO_MSG.saving })).toBe(true);
  expect(isPhotoBusy({ busy: 'removing', message: PHOTO_MSG.removing })).toBe(true);
  expect(isTaskPhotoBusy({ [`${day}/other`]: { busy: 'saving' } }, task.id)).toBe(false);
  expect(isTaskPhotoBusy({ [`2026-12-29/${task.id}`]: { busy: 'saving' } }, task.id)).toBe(true);
});

it('includes photo count in the task summary line', () => {
  expect(summary({ ...task, photos: [] })).toBe('');
  expect(summary({
    ...task,
    minutes: 20,
    difficulty: 'right',
    note: '好',
    photos: [{ name: 'a.jpg', url: '/a' }, { name: 'b.jpg', url: '/b' }],
  })).toBe('20 分钟 · 刚好 · 有备注 · 2 张照片');
});
