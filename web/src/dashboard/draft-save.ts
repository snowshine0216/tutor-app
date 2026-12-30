// Pure late-answer reducers for kept AddQuestionForm and AttemptEditor drafts (F157.20b, F157.21b).
import type { saveAddedQuestion } from './add-question';
import { isTextChanged, nextLastSaved, nextTextSaved, nextTextUnknown, type saveAttemptWithPhoto, type TextPatchState } from './attempt-photo';
import { freshAddKept, type AddKeptState, type EditKeptState } from './draft-store';

type AddOutcome = Awaited<ReturnType<typeof saveAddedQuestion>>;
type EditOutcome = Awaited<ReturnType<typeof saveAttemptWithPhoto>>;

const STALE_SAVE_MSG = '刚才保存的是旧内容，你又有新修改，请再点一次保存。';

const sameAddContent = (cur: AddKeptState, submitted: AddKeptState): boolean =>
  JSON.stringify(cur.draft) === JSON.stringify(submitted.draft) && cur.photo === submitted.photo;

const applyAddOk = (cur: AddKeptState, submitted: AddKeptState, skill: string): { next: AddKeptState; closed: boolean } => {
  if (sameAddContent(cur, submitted)) return { next: freshAddKept(false), closed: true };
  return {
    next: {
      ...cur, saving: false, questionSaved: false, serverExists: true,
      photoUploadUnknown: false, answerLost: false, savedSkill: skill, error: STALE_SAVE_MSG,
    },
    closed: false,
  };
};

export const applyAddSaveResult = (
  cur: AddKeptState,
  submitted: AddKeptState,
  outcome: AddOutcome,
  photoUploadUnknown?: boolean,
): { next: AddKeptState; closed: boolean } => {
  if (!cur.open || cur.id !== submitted.id) return { next: cur, closed: false };
  if (outcome.ok) return applyAddOk(cur, submitted, outcome.skill);
  const same = sameAddContent(cur, submitted);
  return {
    next: {
      ...cur,
      saving: false,
      questionSaved: same ? outcome.questionSaved : false,
      photoUploadUnknown: photoUploadUnknown !== undefined ? photoUploadUnknown : cur.photoUploadUnknown,
      savedSkill: outcome.skill ?? cur.savedSkill,
      answerLost: cur.answerLost || Boolean(outcome.answerLost),
      serverExists: outcome.serverExists !== undefined ? outcome.serverExists : cur.serverExists,
      error: outcome.message,
    },
    closed: false,
  };
};

const sameEditContent = (cur: EditKeptState, submitted: EditKeptState): boolean =>
  !isTextChanged(submitted.value, cur.value) && cur.draft === submitted.draft;

const applyEditOk = (cur: EditKeptState, submitted: EditKeptState, patch?: TextPatchState): { next: EditKeptState | null; closed: boolean } =>
  (sameEditContent(cur, submitted)
    ? { next: null, closed: true }
    : { next: { ...cur, saving: false, lastSaved: submitted.value, textSaved: cur.textSaved || Boolean(patch?.textPatched), textUnknown: false, error: STALE_SAVE_MSG }, closed: false });

export const applyEditSaveResult = (
  cur: EditKeptState | null,
  submitted: EditKeptState,
  outcome: EditOutcome,
  patch?: TextPatchState,
): { next: EditKeptState | null; closed: boolean } => {
  if (!cur || cur.row.id !== submitted.row.id) return { next: cur, closed: false };
  if (outcome.ok) return applyEditOk(cur, submitted, patch);
  return {
    next: {
      ...cur, saving: false,
      lastSaved: nextLastSaved(cur.lastSaved, submitted.value, outcome),
      textSaved: nextTextSaved(cur.textSaved, outcome),
      textUnknown: nextTextUnknown(cur.textUnknown, outcome, patch),
      error: outcome.message,
    },
    closed: false,
  };
};

export const applyAddCancelCheck = (
  cur: AddKeptState,
  submitted: AddKeptState,
): { next: AddKeptState; closed: boolean } => {
  if (!cur.open || cur.id !== submitted.id) return { next: cur, closed: false };
  if (!sameAddContent(cur, submitted)) return { next: { ...cur, checking: false }, closed: false };
  return { next: freshAddKept(false), closed: true };
};

export type PhotoOwner = string | { id: string; openId: string; pickSeq: number };

export const matchesPhotoOwner = (
  cur: { id: string; openId: string; photoSeq: number },
  owner: PhotoOwner | undefined,
): boolean => {
  if (owner === undefined) return true;
  if (typeof owner === 'string') return cur.id === owner;
  return cur.id === owner.id && cur.openId === owner.openId && cur.photoSeq === owner.pickSeq;
};

export const applyAddPhotoEvent = (
  cur: AddKeptState,
  owner: PhotoOwner | undefined,
  fn: (p: AddKeptState) => AddKeptState,
): AddKeptState => (!cur.open || !matchesPhotoOwner(cur, owner) ? cur : fn(cur));

export const applyEditPhotoEvent = (
  cur: EditKeptState | null,
  owner: PhotoOwner | undefined,
  fn: (p: EditKeptState) => EditKeptState,
): EditKeptState | null => (!cur || !matchesPhotoOwner({ id: cur.row.id, openId: cur.openId, photoSeq: cur.photoSeq }, owner) ? cur : fn(cur));

export const isReadingPhoto = (k: { open?: boolean; photoSeq: number; readingPhotoSeq?: number | null } | null): boolean =>
  Boolean(k && k.open !== false && k.readingPhotoSeq !== null && k.readingPhotoSeq !== undefined && k.readingPhotoSeq === k.photoSeq);

const readingSeqOf = (photoSeq: number, owner: PhotoOwner | undefined, reading: boolean): number | null => {
  if (!reading) return null;
  return owner && typeof owner === 'object' ? owner.pickSeq : photoSeq;
};

export const setAddReading = (cur: AddKeptState, owner: PhotoOwner | undefined, reading: boolean): AddKeptState =>
  applyAddPhotoEvent(cur, owner, (p) => {
    const readingPhotoSeq = readingSeqOf(p.photoSeq, owner, reading);
    return p.readingPhotoSeq === readingPhotoSeq ? p : { ...p, readingPhotoSeq };
  });

export const setEditReading = (cur: EditKeptState | null, owner: PhotoOwner | undefined, reading: boolean): EditKeptState | null =>
  applyEditPhotoEvent(cur, owner, (p) => {
    const readingPhotoSeq = readingSeqOf(p.photoSeq, owner, reading);
    return p.readingPhotoSeq === readingPhotoSeq ? p : { ...p, readingPhotoSeq };
  });
