import { describe, expect, it } from 'vitest';
import { ApiError, type AttemptRow, type SettingsResponse } from '../api';
import { practiceForSelection } from '../dashboard/selection';
import {
  addUploadFiles,
  buildPracticePhotos,
  gradingModelName,
  groupSavedPhotos,
  MAX_WORKSHEET_PHOTOS,
  PHOTO_LIMIT_TEXT,
  PHOTO_READ_ERROR,
  photoModelNotice,
  PHOTOS_LOST_ERROR,
  practiceErrorMessage,
  resolvePracticePhotos,
} from './worksheet-photos';

const row = (id: string, question: string, url?: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-28', source: 'homework', subject: 'math', skill: '加法',
  question, student: '1', correct: '2', right: false, err: 'careless',
  ...(url ? { photo: { url } } : {}),
});

describe('T158 worksheet-photos helpers', () => {
  it('includes attempt id beside mistake text in practiceForSelection', { meta: { guards: ['R395.9'] } }, () => {
    const req = practiceForSelection([row('a1', '8 + 5 ='), row('a2', '9 + 4 =', '/api/photos/p1.jpg')]);
    expect(req?.mistakes[0]).toMatchObject({ id: 'a1', question: '8 + 5 =' });
    expect(req?.mistakes[1]).toMatchObject({ id: 'a2', question: '9 + 4 =' });
  });

  it('groups shared worksheet pages into one picture with first words of each question', { meta: { guards: ['R395.9'] } }, () => {
    const groups = groupSavedPhotos([
      row('a1', '小明有8颗糖，又得到了5颗糖，现在一共有多少颗糖？', '/api/photos/p1.jpg'),
      row('a2', '小红有3个苹果，又买了4个', '/api/photos/p1.jpg'),
      row('a3', '没有图片的题'),
      row('a4', '9 + 6 =', '/api/photos/p2.jpg'),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].url).toBe('/api/photos/p1.jpg');
    expect(groups[0].attemptId).toBe('a1');
    expect(groups[0].labels).toHaveLength(2);
    expect(groups[0].labels[0]).toContain('小明有8颗糖');
    expect(groups[1].url).toBe('/api/photos/p2.jpg');
    expect(buildPracticePhotos(groups, ['/api/photos/p1.jpg'], [{ id: 'u1', dataUrl: 'data:image/jpeg;base64,abc', base64: 'abc' }]))
      .toEqual([{ attempt: 'a1' }, { image: 'abc' }]);
  });

  it('keeps good uploads when one cannot be opened and enforces max 6', { meta: { guards: ['R395.9'] } }, async () => {
    const good = new File(['ok'], 'ok.jpg', { type: 'image/jpeg' });
    const bad = new File(['bad'], 'bad.jpg', { type: 'image/jpeg' });
    let n = 0;
    const res = await addUploadFiles(
      [bad, good, good, good],
      2,
      async (f) => {
        if (f === bad) throw new Error('corrupt');
        return { base64: `b64-${n}`, mime: 'image/jpeg', dataUrl: `data:image/jpeg;base64,b64-${n}` };
      },
      () => `u-${++n}`,
    );
    expect(res.added).toHaveLength(1);
    expect(res.failed).toBe(true);
    expect(res.hitLimit).toBe(true);
    expect(MAX_WORKSHEET_PHOTOS).toBe(6);
    expect(PHOTO_READ_ERROR).toBe('这张照片打不开，换一张试试。');
    expect(PHOTO_LIMIT_TEXT).toBe('最多 6 张。');
  });

  it('formats the grading model notice and practice errors in Chinese', { meta: { guards: ['R395.9', 'R395.11'] } }, () => {
    const settings = {
      settings: { grading: { provider: 'qwen', effort: 'low' } },
      models: [{ id: 'qwen', model: 'qwen3.8-flash', label: 'Qwen 3.8 Flash', available: true }],
    } as SettingsResponse;
    expect(gradingModelName(settings)).toBe('Qwen 3.8 Flash');
    expect(photoModelNotice('Qwen 3.8 Flash')).toBe('会用看图的模型（Qwen 3.8 Flash）来出题。');
    expect(practiceErrorMessage(new ApiError(400, { code: 'bad_photo', message: '这张参考图片对应的题目已删除或找不到。' }), '出错'))
      .toBe('这张参考图片对应的题目已删除或找不到。');
    expect(practiceErrorMessage(new ApiError(503, { code: 'provider_unavailable', missing: 'DASHSCOPE_API_KEY' }), '出错'))
      .toContain('DASHSCOPE_API_KEY');
    expect(practiceErrorMessage(new Error('network'), '出错')).toBe('出错');
  });

  it('resolves kept photos by token and refuses to silently drop missing photos on reload', { meta: { guards: ['R395.10'] } }, () => {
    const kept = { token: 'tok-1', photos: [{ image: 'abc' }] };
    expect(resolvePracticePhotos('tok-1', kept)).toEqual({ ok: true, photos: [{ image: 'abc' }] });
    expect(resolvePracticePhotos('tok-1', null)).toEqual({ ok: false, message: PHOTOS_LOST_ERROR });
    expect(resolvePracticePhotos('tok-1', { token: 'other', photos: [] })).toEqual({ ok: false, message: PHOTOS_LOST_ERROR });
    expect(resolvePracticePhotos(undefined, kept)).toEqual({ ok: true, photos: [] });
  });
});
