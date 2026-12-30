import type { AttemptRow } from '../api';
import { keptValue, type Store } from '../keep';
import type { AddedInfo } from '../list/attempts';
import { newClientUuid } from '../today/write-meta';
import { initialAddDraft, isAddDirty, newQuestionId, type AddDraft } from './add-question';
import { initialPhotoDraft, isTextChanged, type PhotoDraft } from './attempt-photo';

export type DashboardSavedEvent =
  | { kind: 'add'; id: string; info: AddedInfo }
  | { kind: 'edit'; id: string; row?: AttemptRow }
  | { kind: 'cancel'; id: string; refresh: boolean; message: string };

export const SAVED_EVENT_KEY = 'dashboard.savedEvent';

export type AddKeptState = {
  open: boolean;
  id: string;
  openId: string;
  photoSeq: number;
  readingPhotoSeq: number | null;
  initialDay: string;
  draft: AddDraft;
  photo: PhotoDraft;
  photoUploadUnknown: boolean;
  questionSaved: boolean;
  savedSkill: string;
  answerLost: boolean;
  serverExists: boolean | null;
  saving: boolean;
  checking: boolean;
  topicNotice: string;
  error: string;
  photoError: string;
};

export type EditKeptState = {
  row: AttemptRow;
  openId: string;
  photoSeq: number;
  readingPhotoSeq: number | null;
  value: AttemptRow;
  lastSaved: AttemptRow;
  draft: PhotoDraft;
  textSaved: boolean;
  textUnknown: boolean;
  saving: boolean;
  error: string;
  photoError: string;
};

export const ADD_KEPT_KEY = 'dashboard.add';
export const EDIT_KEPT_KEY = 'dashboard.edit';

export const freshAddKept = (open = false): AddKeptState => {
  const draft = initialAddDraft();
  return {
    open, id: newQuestionId(), openId: newClientUuid(), photoSeq: 0, readingPhotoSeq: null, initialDay: draft.day, draft, photo: initialPhotoDraft,
    photoUploadUnknown: false, questionSaved: false, savedSkill: '未分类', answerLost: false, serverExists: null,
    saving: false, checking: false, topicNotice: '', error: '', photoError: '',
  };
};

export const freshEditKept = (row: AttemptRow): EditKeptState => ({
  row, openId: newClientUuid(), photoSeq: 0, readingPhotoSeq: null, value: row, lastSaved: row, draft: initialPhotoDraft, textSaved: false, textUnknown: false, saving: false, error: '', photoError: '',
});

export const isAddKeptDirty = (k: AddKeptState): boolean =>
  k.open && ((!k.questionSaved && isAddDirty(k.draft, k.photo, k.initialDay)) || (k.questionSaved && (k.photo.kind !== 'keep' || k.photoUploadUnknown)));

export const isEditKeptDirty = (k: EditKeptState | null): boolean =>
  Boolean(k && (k.textUnknown || isTextChanged(k.lastSaved, k.value) || k.draft.kind !== 'keep'));

export const hasUnsavedDashboardDraft = (store: Store): boolean => {
  const add = keptValue<AddKeptState | null>(store, ADD_KEPT_KEY, null);
  return Boolean(add && isAddKeptDirty(add))
    || isEditKeptDirty(keptValue(store, EDIT_KEPT_KEY, null));
};
