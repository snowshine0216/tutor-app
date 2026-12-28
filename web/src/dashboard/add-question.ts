import type { Subject } from '@tutor/shared';
import type { AddedKind } from '../api';
import { PHOTO_SAVE_ERROR, type PhotoDraft } from './attempt-photo';

export type SelectedTopic = { id: number; topic: string };
export type AddDraft = {
  kind: AddedKind; subject: Subject; day: string; question: string;
  student: string; correct: string; err: string; topics: SelectedTopic[];
};

const pad = (n: number) => String(n).padStart(2, '0');
export const localToday = (d = new Date()): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const newQuestionId = (): string => crypto.randomUUID();

export const initialAddDraft = (day = localToday()): AddDraft => ({
  kind: 'wrong', subject: 'math', day, question: '', student: '', correct: '', err: '', topics: [],
});

export const isAddDirty = (draft: AddDraft, photo: PhotoDraft, initialDay?: string): boolean =>
  Boolean(
    draft.question.trim()
    || draft.student.trim()
    || draft.correct.trim()
    || draft.err.trim()
    || draft.topics.length
    || photo.kind !== 'keep'
    || (initialDay !== undefined && draft.day !== initialDay),
  );

type AddPayload = {
  id: string; kind: AddedKind; subject: Subject; day: string;
  question: string; student: string; correct: string; err: string; topics: number[];
};

export type AddDeps = {
  postAdded: (body: AddPayload) => Promise<{ id: string; saved: 1; skill: string }>;
  putPhoto: (id: string, image: string) => Promise<unknown>;
};

type AddOutcome =
  | { ok: true; id: string; skill: string }
  | { ok: false; stage: 'text' | 'photo'; message: string; questionSaved: boolean; skill?: string };

const toPayload = (id: string, draft: AddDraft): AddPayload => ({
  id,
  kind: draft.kind,
  subject: draft.subject,
  day: draft.day,
  question: draft.question.trim(),
  student: draft.kind === 'saved' ? '' : draft.student,
  correct: draft.correct,
  err: draft.kind === 'wrong' ? draft.err : '',
  topics: draft.topics.map((t) => t.id),
});

const uploadAddedPhoto = async (id: string, photo: PhotoDraft, skill: string, deps: AddDeps): Promise<AddOutcome> => {
  if (photo.kind !== 'replace') return { ok: true, id, skill };
  try {
    await deps.putPhoto(id, photo.photo.base64);
    return { ok: true, id, skill };
  } catch {
    return { ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR, questionSaved: true, skill };
  }
};

export const saveAddedQuestion = async (
  id: string,
  draft: AddDraft,
  photo: PhotoDraft,
  alreadySaved: boolean,
  deps: AddDeps,
  savedSkill = '未分类',
): Promise<AddOutcome> => {
  if (alreadySaved) return uploadAddedPhoto(id, photo, savedSkill, deps);
  let skill = savedSkill;
  try {
    const res = await deps.postAdded(toPayload(id, draft));
    skill = res.skill;
  } catch (err) {
    return { ok: false, stage: 'text', message: err instanceof Error ? err.message : '保存失败，请重试。', questionSaved: false };
  }
  return uploadAddedPhoto(id, photo, skill, deps);
};
