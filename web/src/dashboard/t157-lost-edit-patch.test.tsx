import { describe, expect, it, vi } from 'vitest';
import { ApiError, type AttemptRow } from '../api';
import type { Photo } from '../photo';
import { PHOTO_SAVE_ERROR, saveAttemptWithPhoto, type TextPatchState } from './attempt-photo';
import { applyEditSaveResult } from './draft-save';
import { EDIT_KEPT_KEY, freshEditKept, hasUnsavedDashboardDraft, isEditKeptDirty } from './draft-store';

const samplePhoto: Photo = { base64: 'IMG', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,IMG' };
const wrongRow = (over: Partial<AttemptRow> = {}): AttemptRow => ({
  id: 'e1', ts: 1, day: '2026-12-29', source: 'practice', added: 'wrong', subject: 'math',
  skill: '口算', question: '3+5=', student: '9', correct: '8', right: false, err: 'careless', ...over,
});
const savedDeps = (patchImpl: () => Promise<unknown>, putImpl = async () => undefined) => ({
  patchAttempt: vi.fn(patchImpl), putPhoto: vi.fn(putImpl), deletePhoto: vi.fn(async () => undefined),
});

const runPatchAttempt = async (initial: AttemptRow, next: AttemptRow, patchImpl: () => Promise<unknown>) => {
  let state: TextPatchState | undefined;
  const out = await saveAttemptWithPhoto(initial.id, next, { kind: 'keep' }, savedDeps(patchImpl), initial, false, (s) => { state = s; });
  return { out, state };
};

const checkInitialFailures = async (initial: AttemptRow, asSaved: AttemptRow) => {
  const net = await runPatchAttempt(initial, asSaved, async () => { throw new TypeError('Failed to fetch'); });
  const bad5xx = await runPatchAttempt(initial, asSaved, async () => { throw new ApiError(502, { message: 'Bad Gateway' }); });
  const bad4xx = await runPatchAttempt(initial, asSaved, async () => { throw new ApiError(400, { code: 'bad_request' }); });
  expect([net.state, bad5xx.state, bad4xx.state]).toEqual([
    { textPatched: false, textUnknown: true },
    { textPatched: false, textUnknown: true },
    { textPatched: false, textUnknown: false },
  ]);
  const base = freshEditKept(initial);
  const after4xx = applyEditSaveResult(base, { ...base, value: asSaved }, bad4xx.out, bad4xx.state).next!;
  expect([after4xx.textUnknown, isEditKeptDirty({ ...after4xx, value: initial })]).toEqual([false, false]);
  return { base, net, bad4xx };
};

const checkRetryAndStaleOk = async (initial: AttemptRow, afterLost: ReturnType<typeof freshEditKept>, bad4xx: { out: Awaited<ReturnType<typeof saveAttemptWithPhoto>>; state?: TextPatchState }) => {
  const reverted = { ...afterLost, value: initial, draft: { kind: 'replace' as const, photo: samplePhoto } };
  const retryDeps = savedDeps(async () => ({ saved: 1 }), async () => { throw new Error('503'); });
  let retryPatch: TextPatchState | undefined;
  const retryPhotoFail = await saveAttemptWithPhoto(initial.id, reverted.value, reverted.draft, retryDeps, reverted.lastSaved, reverted.textUnknown, (s) => { retryPatch = s; });
  expect(retryDeps.patchAttempt).toHaveBeenCalledWith('e1', expect.objectContaining({ kind: 'wrong', student: '9' }));
  expect(retryPatch).toEqual({ textPatched: true, textUnknown: false });
  expect(applyEditSaveResult(reverted, reverted, retryPhotoFail, retryPatch).next?.textUnknown).toBe(false);
  expect(applyEditSaveResult(reverted, reverted, bad4xx.out, bad4xx.state).next?.textUnknown).toBe(true);
  expect(applyEditSaveResult(reverted, reverted, { ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR }).next?.textUnknown).toBe(true);
  const newer = { ...afterLost, value: { ...initial, question: '3+6=' } };
  const staleOk = applyEditSaveResult(newer, reverted, { ok: true }, { textPatched: true, textUnknown: false });
  expect(staleOk).toMatchObject({ closed: false, next: { textUnknown: false, textSaved: true, value: { question: '3+6=' }, lastSaved: { question: '3+5=' } } });
};

describe('F157.37 lost edit PATCH answer', () => {
  it('marks textUnknown on lost PATCH, forces PATCH when text looks unchanged, and clears on success', { meta: { guards: ['R394.46'] } }, async () => {
    const initial = wrongRow();
    const asSaved: AttemptRow = { ...initial, added: 'saved', student: '', err: '' };
    const { base, net, bad4xx } = await checkInitialFailures(initial, asSaved);
    const afterLost = applyEditSaveResult(base, { ...base, value: asSaved }, net.out, net.state).next!;
    expect([afterLost.textUnknown, isEditKeptDirty({ ...afterLost, value: initial }), hasUnsavedDashboardDraft({ [EDIT_KEPT_KEY]: { ...afterLost, value: initial } })]).toEqual([true, true, true]);
    await checkRetryAndStaleOk(initial, afterLost, bad4xx);
  });
});
