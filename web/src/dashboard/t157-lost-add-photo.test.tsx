import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api';
import type { Photo } from '../photo';
import { initialAddDraft, saveAddedQuestion, type AddDeps } from './add-question';
import { PHOTO_SAVE_ERROR } from './attempt-photo';
import { applyAddSaveResult } from './draft-save';
import { freshAddKept, isAddKeptDirty } from './draft-store';

const samplePhoto: Photo = { base64: 'IMG', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,IMG' };
const draft = { ...initialAddDraft('2026-12-29'), question: '4 + 5 =', student: '8', correct: '9' };

const makeDeps = (over: Partial<AddDeps> = {}): AddDeps & { deletePhoto: ReturnType<typeof vi.fn> } => ({
  postAdded: vi.fn(async (body) => ({ id: body.id, saved: 1 as const, skill: '口算' })),
  putPhoto: vi.fn(async () => undefined),
  deletePhoto: vi.fn(async () => undefined),
  ...over,
}) as AddDeps & { deletePhoto: ReturnType<typeof vi.fn> };

const checkLostPutThenDelete = async () => {
  const deps = makeDeps({ putPhoto: vi.fn(async () => { throw new TypeError('Failed to fetch'); }), deletePhoto: vi.fn(async () => { throw new Error('503'); }) });
  let unknown: boolean | undefined;
  const first = await saveAddedQuestion('id-1', draft, { kind: 'replace', photo: samplePhoto }, false, deps, '未分类', { onPhotoUploadUnknown: (u) => { unknown = u; } });
  expect([first.ok, unknown]).toEqual([false, true]);
  const failDel = await saveAddedQuestion('id-1', draft, { kind: 'keep' }, true, deps, '口算', { photoUploadUnknown: true, onPhotoUploadUnknown: (u) => { unknown = u; } });
  expect(deps.deletePhoto).toHaveBeenCalledWith('id-1');
  expect([failDel, unknown]).toEqual([{ ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR, questionSaved: true, skill: '口算' }, true]);
  const ok404 = makeDeps({ deletePhoto: vi.fn(async () => { throw new ApiError(404, { code: 'not_found' }); }) });
  expect(await saveAddedQuestion('id-1', draft, { kind: 'keep' }, true, ok404, '口算', { photoUploadUnknown: true, onPhotoUploadUnknown: (u) => { unknown = u; } })).toMatchObject({ ok: true, id: 'id-1' });
  expect(unknown).toBe(false);
  const okDel = makeDeps();
  expect(await saveAddedQuestion('id-1', draft, { kind: 'remove' }, true, okDel, '口算', { photoUploadUnknown: true, onPhotoUploadUnknown: (u) => { unknown = u; } })).toMatchObject({ ok: true, id: 'id-1' });
  expect(okDel.deletePhoto).toHaveBeenCalledWith('id-1');
};

const checkNoDeleteWithoutLostPut = async () => {
  const freshDeps = makeDeps();
  expect(await saveAddedQuestion('id-2', draft, { kind: 'keep' }, false, freshDeps)).toMatchObject({ ok: true, id: 'id-2' });
  expect(freshDeps.deletePhoto).not.toHaveBeenCalled();
  let unknown: boolean | undefined;
  const refused = makeDeps({ putPhoto: vi.fn(async () => { throw new ApiError(400, { code: 'bad_image' }); }) });
  await saveAddedQuestion('id-3', draft, { kind: 'replace', photo: samplePhoto }, false, refused, '未分类', { onPhotoUploadUnknown: (u) => { unknown = u; } });
  expect(unknown).toBe(false);
  expect(await saveAddedQuestion('id-3', draft, { kind: 'keep' }, true, refused, '口算', { photoUploadUnknown: false })).toMatchObject({ ok: true, id: 'id-3' });
  expect(refused.deletePhoto).not.toHaveBeenCalled();
  const kept = { ...freshAddKept(true), saving: true, draft, photo: { kind: 'replace' as const, photo: samplePhoto } };
  const res = applyAddSaveResult(kept, kept, { ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR, questionSaved: true, skill: '口算' }, true);
  expect([res.closed, res.next.photoUploadUnknown, isAddKeptDirty({ ...res.next, photo: { kind: 'keep' } })]).toEqual([false, true, true]);
};

describe('F157.38 lost add photo upload', () => {
  it('sends DELETE before closing when removing/undoing after a lost photo upload and skips DELETE otherwise', { meta: { guards: ['R394.47'] } }, async () => {
    await checkLostPutThenDelete();
    await checkNoDeleteWithoutLostPut();
  });
});
