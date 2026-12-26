import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AttemptRow } from '../api';
import type { Photo } from '../photo';
import { AttemptEditor } from './AttemptEditor';
import { AttemptPhotoField } from './AttemptPhotoField';
import {
  attemptPatchBody, cancelAction, initialPhotoDraft, nextTextSaved, PHOTO_READ_ERROR, PHOTO_SAVE_ERROR,
  photoDraftView, pickPhotoFile, reducePhotoDraft, saveAttemptWithPhoto,
} from './attempt-photo';

const samplePhoto: Photo = { base64: 'NEWBASE64', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,NEWBASE64' };
const baseRow: AttemptRow = {
  id: 'a1', ts: 1, day: '2026-12-25', source: 'homework', subject: 'math', skill: '图形',
  question: '哪个只能推动？', student: '球', correct: '正方体', right: false, err: 'careless',
  photo: { url: '/api/photos/old.jpg' },
};
const noPhotoRow: AttemptRow = {
  id: 'a2', ts: 2, day: '2026-12-25', source: 'practice', subject: 'math', skill: '加法',
  question: '3 + 4 =', student: '6', correct: '7', right: false, err: 'careless',
};

describe('attempt-photo draft state', () => {
  it('PAGE: reducer handles replace, remove and undo without mutating previous state', { meta: { guards: ['R320.50'] } }, () => {
    const kept = initialPhotoDraft;
    const replaced = reducePhotoDraft(kept, { type: 'replace', photo: samplePhoto });
    const removed = reducePhotoDraft(replaced, { type: 'remove' });
    const undone = reducePhotoDraft(removed, { type: 'undo' });
    expect(kept).toEqual({ kind: 'keep' });
    expect(replaced).toEqual({ kind: 'replace', photo: samplePhoto });
    expect(removed).toEqual({ kind: 'remove' });
    expect(undone).toEqual({ kind: 'keep' });
  });

  it('PAGE: draft view shows 添加图片 without photo, 换一张 and 移除图片 with photo, and pending notes', { meta: { guards: ['R320.51'] } }, () => {
    expect(photoDraftView(undefined, initialPhotoDraft)).toMatchObject({ previewUrl: null, pickLabel: '添加图片', canRemove: false, canUndo: false, pendingNote: '' });
    expect(photoDraftView('/api/photos/old.jpg', initialPhotoDraft)).toMatchObject({ previewUrl: '/api/photos/old.jpg', pickLabel: '换一张', canRemove: true, canUndo: false, pendingNote: '' });
    expect(photoDraftView(undefined, { kind: 'replace', photo: samplePhoto })).toMatchObject({ previewUrl: samplePhoto.dataUrl, pickLabel: '换一张', canRemove: true, canUndo: true });
    expect(photoDraftView('/api/photos/old.jpg', { kind: 'remove' })).toMatchObject({ previewUrl: null, pickLabel: '添加图片', canRemove: false, canUndo: true });
  });

  it('PAGE: unreadable file returns 这张图片打不开，请换一张 and keeps previous draft', { meta: { guards: ['R320.52'] } }, async () => {
    const fakeFile = new File(['bad'], 'bad.heic', { type: 'image/heic' });
    const failed = await pickPhotoFile(fakeFile, async () => { throw new Error('decode failed'); });
    expect(failed).toEqual({ ok: false, message: PHOTO_READ_ERROR });
    expect(PHOTO_READ_ERROR).toBe('这张图片打不开，请换一张');
    const ok = await pickPhotoFile(fakeFile, async () => samplePhoto);
    expect(ok).toEqual({ ok: true, photo: samplePhoto });
  });
});

describe('attempt-photo save sequence', () => {
  it('PAGE: PATCH body strips photo field and sends text before picture for replace', { meta: { guards: ['R320.53'] } }, async () => {
    const order: string[] = [];
    const patchBody = attemptPatchBody(baseRow);
    expect('photo' in patchBody).toBe(false);
    const outcome = await saveAttemptWithPhoto(baseRow.id, baseRow, { kind: 'replace', photo: samplePhoto }, {
      patchAttempt: async (_id, body) => { order.push('patch'); expect('photo' in body).toBe(false); },
      putPhoto: async (_id, image) => { order.push(`put:${image}`); },
      deletePhoto: async () => { order.push('delete'); },
    });
    expect(outcome).toEqual({ ok: true });
    expect(order).toEqual(['patch', 'put:NEWBASE64']);
  });

  it('PAGE: save with remove sends PATCH without photo then DELETE, and keep skips picture calls', { meta: { guards: ['R320.54'] } }, async () => {
    const order: string[] = [];
    const deps = {
      patchAttempt: async (_id: string, body: Omit<AttemptRow, 'photo'>) => { order.push('patch'); expect('photo' in body).toBe(false); },
      putPhoto: async () => { order.push('put'); },
      deletePhoto: async () => { order.push('delete'); },
    };
    expect(await saveAttemptWithPhoto('a1', baseRow, { kind: 'remove' }, deps)).toEqual({ ok: true });
    expect(await saveAttemptWithPhoto('a1', baseRow, { kind: 'keep' }, deps)).toEqual({ ok: true });
    expect(order).toEqual(['patch', 'delete', 'patch']);
  });

  it('PAGE: text save failure stops before any picture request', { meta: { guards: ['R320.55'] } }, async () => {
    const putPhoto = vi.fn(async () => undefined);
    const deletePhoto = vi.fn(async () => undefined);
    const outcome = await saveAttemptWithPhoto('a1', baseRow, { kind: 'replace', photo: samplePhoto }, {
      patchAttempt: async () => { throw new Error('网络出错'); },
      putPhoto,
      deletePhoto,
    });
    expect(outcome).toEqual({ ok: false, stage: 'text', message: '网络出错' });
    expect(putPhoto).not.toHaveBeenCalled();
    expect(deletePhoto).not.toHaveBeenCalled();
  });

  it('PAGE: picture failure after text save reports 图片没保存 and retry sends text again then picture', { meta: { guards: ['R320.56'] } }, async () => {
    const order: string[] = [];
    let attempt = 0;
    const deps = {
      patchAttempt: async () => { order.push('patch'); },
      putPhoto: async () => { order.push('put'); attempt += 1; if (attempt === 1) throw new Error('500'); },
      deletePhoto: async () => { order.push('delete'); },
    };
    const draft = { kind: 'replace' as const, photo: samplePhoto };
    const first = await saveAttemptWithPhoto('a1', baseRow, draft, deps);
    expect(first).toMatchObject({ ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR });
    expect(PHOTO_SAVE_ERROR).toContain('图片没保存');
    const second = await saveAttemptWithPhoto('a1', baseRow, draft, deps);
    expect(second).toEqual({ ok: true });
    expect(order).toEqual(['patch', 'put', 'patch', 'put']);
  });

  it('PAGE: cancel refreshes the list once text was saved, even after a later text failure', { meta: { guards: ['R320.60'] } }, () => {
    expect(cancelAction(nextTextSaved(false, { ok: false, stage: 'text', message: 'fail' }))).toEqual({ close: true, refresh: false });
    const afterPhotoFail = nextTextSaved(false, { ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR });
    expect(afterPhotoFail).toBe(true);
    expect(cancelAction(afterPhotoFail)).toEqual({ close: true, refresh: true });
    expect(cancelAction(nextTextSaved(afterPhotoFail, { ok: false, stage: 'text', message: 'fail' }))).toEqual({ close: true, refresh: true });
  });
});

describe('AttemptEditor and AttemptPhotoField rendering', () => {
  it('PAGE: AttemptEditor renders 配图 alongside all existing fields and buttons unchanged', { meta: { guards: ['R320.57'] } }, () => {
    const withHtml = renderToStaticMarkup(<AttemptEditor row={baseRow} close={() => undefined} saved={() => undefined} />);
    const withoutHtml = renderToStaticMarkup(<AttemptEditor row={noPhotoRow} close={() => undefined} saved={() => undefined} />);
    for (const label of ['编辑答题记录', '科目', '答题日期', '知识点', '题目', '孩子的答案', '正确答案', '对错状态', '错误类型', '配图', '取消编辑', '保存修改']) {
      expect(withHtml).toContain(label);
      expect(withoutHtml).toContain(label);
    }
    expect(withHtml).toContain('换一张');
    expect(withHtml).toContain('移除图片');
    expect(withoutHtml).toContain('添加图片');
  });

  it('PAGE: AttemptPhotoField disables file input and action buttons while saving', { meta: { guards: ['R320.58'] } }, () => {
    const html = renderToStaticMarkup(
      <AttemptPhotoField
        existingUrl="/api/photos/old.jpg"
        draft={{ kind: 'replace', photo: samplePhoto }}
        error=""
        disabled
        onChange={() => undefined}
        onError={() => undefined}
        onReading={() => undefined}
      />,
    );
    const input = html.match(/<input[^>]*type="file"[^>]*>/)?.[0] ?? '';
    expect(input).toContain('disabled=""');
    expect(html.match(/<button[^>]*>移除图片<\/button>/)?.[0]).toContain('disabled=""');
    expect(html.match(/<button[^>]*>撤销<\/button>/)?.[0]).toContain('disabled=""');
  });
});
