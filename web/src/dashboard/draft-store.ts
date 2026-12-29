import type { AttemptRow } from '../api';
import { initialAddDraft, newQuestionId, type AddDraft } from './add-question';
import { initialPhotoDraft, type PhotoDraft } from './attempt-photo';

export type AddKeptState = {
  open: boolean;
  id: string;
  initialDay: string;
  draft: AddDraft;
  photo: PhotoDraft;
  questionSaved: boolean;
  savedSkill: string;
  answerLost: boolean;
  serverExists: boolean | null;
  topicNotice: string;
  error: string;
  photoError: string;
};

export type EditKeptState = {
  row: AttemptRow;
  value: AttemptRow;
  lastSaved: AttemptRow;
  draft: PhotoDraft;
  textSaved: boolean;
  error: string;
  photoError: string;
};

export const ADD_KEPT_KEY = 'dashboard.add';
export const EDIT_KEPT_KEY = 'dashboard.edit';

export const freshAddKept = (open = false): AddKeptState => {
  const draft = initialAddDraft();
  return {
    open, id: newQuestionId(), initialDay: draft.day, draft, photo: initialPhotoDraft,
    questionSaved: false, savedSkill: '未分类', answerLost: false, serverExists: null,
    topicNotice: '', error: '', photoError: '',
  };
};

export const freshEditKept = (row: AttemptRow): EditKeptState => ({
  row, value: row, lastSaved: row, draft: initialPhotoDraft, textSaved: false, error: '', photoError: '',
});
