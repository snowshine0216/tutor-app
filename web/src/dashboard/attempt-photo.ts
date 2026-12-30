// Pure state, view model and save sequence for the 配图 field inside AttemptEditor (T127).
import type { AttemptRow } from '../api';
import type { Photo } from '../photo';
import { friendlyError, isDefinitelyNotStored } from './attempt-api';

export const PHOTO_READ_ERROR = '这张图片打不开，请换一张';
export const PHOTO_SAVE_ERROR = '图片没保存，请重试。';

export type PhotoDraft = { kind: 'keep' } | { kind: 'replace'; photo: Photo } | { kind: 'remove' };
export type PhotoDraftEvent = { type: 'replace'; photo: Photo } | { type: 'remove' } | { type: 'undo' };
type PhotoDraftView = { previewUrl: string | null; pickLabel: '添加图片' | '换一张'; canRemove: boolean; canUndo: boolean; pendingNote: string };

export const initialPhotoDraft: PhotoDraft = { kind: 'keep' };

export const reducePhotoDraft = (_state: PhotoDraft, event: PhotoDraftEvent): PhotoDraft => {
  if (event.type === 'replace') return { kind: 'replace', photo: event.photo };
  if (event.type === 'remove') return { kind: 'remove' };
  return initialPhotoDraft;
};

export const photoDraftView = (existingUrl: string | undefined, draft: PhotoDraft): PhotoDraftView => {
  if (draft.kind === 'replace') {
    return { previewUrl: draft.photo.dataUrl, pickLabel: '换一张', canRemove: true, canUndo: true, pendingNote: '已选择新图片，保存修改后生效' };
  }
  if (draft.kind === 'remove') {
    return { previewUrl: null, pickLabel: '添加图片', canRemove: false, canUndo: true, pendingNote: '已移除图片，保存修改后生效' };
  }
  return existingUrl
    ? { previewUrl: existingUrl, pickLabel: '换一张', canRemove: true, canUndo: false, pendingNote: '' }
    : { previewUrl: null, pickLabel: '添加图片', canRemove: false, canUndo: false, pendingNote: '' };
};

const TEXT_FIELDS = ['subject', 'day', 'skill', 'question', 'student', 'correct', 'right', 'err', 'added'] as const;

export const isTextChanged = (initial: AttemptRow, current: AttemptRow): boolean =>
  TEXT_FIELDS.some((key) => initial[key] !== current[key]);

export const attemptPatchBody = (row: AttemptRow): Omit<AttemptRow, 'photo'> & { kind?: AttemptRow['added'] } => {
  const { photo: _photo, added, ...body } = row;
  return added ? { ...body, kind: added } : body;
};

export const pickPhotoFile = async (
  file: File,
  shrink: (f: File) => Promise<Photo>,
): Promise<{ ok: true; photo: Photo } | { ok: false; message: string }> => {
  try {
    return { ok: true, photo: await shrink(file) };
  } catch {
    return { ok: false, message: PHOTO_READ_ERROR };
  }
};

type SaveDeps = {
  patchAttempt: (id: string, body: Omit<AttemptRow, 'photo'>) => Promise<unknown>;
  putPhoto: (id: string, image: string) => Promise<unknown>;
  deletePhoto: (id: string) => Promise<unknown>;
};

type SaveOutcome = { ok: true } | { ok: false; stage: 'text' | 'photo'; message: string };
export type TextPatchState = { textPatched: boolean; textUnknown: boolean };

export const nextTextSaved = (prev: boolean, outcome: SaveOutcome): boolean =>
  prev || (!outcome.ok && outcome.stage === 'photo');

export const nextTextUnknown = (prev: boolean, outcome: SaveOutcome, patch?: TextPatchState): boolean => {
  if (patch?.textPatched) return false;
  if (!outcome.ok && outcome.stage === 'text') return prev || Boolean(patch?.textUnknown);
  return prev;
};

export const nextLastSaved = (prev: AttemptRow, submitted: AttemptRow, outcome: SaveOutcome): AttemptRow =>
  (outcome.ok || outcome.stage === 'photo' ? submitted : prev);

export const cancelAction = (textSaved: boolean): { close: true; refresh: boolean } =>
  ({ close: true, refresh: textSaved });

export const saveAttemptWithPhoto = async (
  id: string,
  row: AttemptRow,
  draft: PhotoDraft,
  deps: SaveDeps,
  initial?: AttemptRow,
  forcePatch = false,
  onPatchState?: (state: TextPatchState) => void,
): Promise<SaveOutcome> => {
  if (forcePatch || !initial || isTextChanged(initial, row)) {
    try {
      await deps.patchAttempt(id, attemptPatchBody(row));
      onPatchState?.({ textPatched: true, textUnknown: false });
    } catch (err) {
      onPatchState?.({ textPatched: false, textUnknown: !isDefinitelyNotStored(err) });
      return { ok: false, stage: 'text', message: friendlyError(err, '保存失败，请重试。') };
    }
  }
  return savePhotoOnly(id, draft, deps);
};

const savePhotoOnly = async (id: string, draft: PhotoDraft, deps: SaveDeps): Promise<SaveOutcome> => {
  if (draft.kind === 'keep') return { ok: true };
  try {
    if (draft.kind === 'replace') await deps.putPhoto(id, draft.photo.base64);
    else await deps.deletePhoto(id);
    return { ok: true };
  } catch {
    return { ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR };
  }
};
