import type { Subject } from '@tutor/shared';
import { ApiError, type AddedKind, type AttemptRow } from '../api';
import { newClientUuid } from '../today/write-meta';
import { friendlyError, isDefinitelyNotStored } from './attempt-api';
import { PHOTO_SAVE_ERROR, type PhotoDraft } from './attempt-photo';

export type SelectedTopic = { id: number; topic: string };
export type AddDraft = {
  kind: AddedKind; subject: Subject; day: string; question: string;
  student: string; correct: string; err: string; topics: SelectedTopic[];
};

const pad = (n: number) => String(n).padStart(2, '0');
export const localToday = (d = new Date()): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const newQuestionId = (): string => newClientUuid();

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
  deletePhoto?: (id: string) => Promise<unknown>;
  getAttempt?: (id: string) => Promise<AttemptRow & { topics?: number[] }>;
  patchAttempt?: (id: string, body: Record<string, unknown>) => Promise<{ saved: 1 }>;
};

type AddSyncState = {
  answerLost?: boolean;
  serverExists?: boolean | null;
  photoUploadUnknown?: boolean;
  onPhotoUploadUnknown?: (unknown: boolean) => void;
};

type AddOutcome =
  | { ok: true; id: string; skill: string; serverExists?: boolean }
  | { ok: false; stage: 'text' | 'photo'; message: string; questionSaved: boolean; skill?: string; answerLost?: boolean; serverExists?: boolean | null };

const toPayload = (id: string, draft: AddDraft): AddPayload => ({
  id, kind: draft.kind, subject: draft.subject, day: draft.day,
  question: draft.question.trim(), student: draft.kind === 'saved' ? '' : draft.student,
  correct: draft.correct, err: draft.kind === 'wrong' ? draft.err : '', topics: draft.topics.map((t) => t.id),
});

const toPatchPayload = (draft: AddDraft, skill: string): Record<string, unknown> => ({
  kind: draft.kind, subject: draft.subject, skill: draft.topics[0]?.topic.slice(0, 80) || skill || '未分类',
  day: draft.day, question: draft.question.trim(), student: draft.kind === 'saved' ? '' : draft.student,
  correct: draft.correct, right: draft.kind === 'right', err: draft.kind === 'wrong' ? draft.err : '',
  topics: draft.topics.map((t) => t.id),
});

const deleteUnknownPhoto = async (
  id: string, skill: string, deps: AddDeps, serverExists: boolean | undefined, onUnknown?: (unknown: boolean) => void,
): Promise<AddOutcome> => {
  try {
    await deps.deletePhoto!(id);
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) {
      onUnknown?.(true);
      return { ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR, questionSaved: true, skill, ...(serverExists ? { serverExists } : {}) };
    }
  }
  onUnknown?.(false);
  return { ok: true, id, skill, ...(serverExists ? { serverExists } : {}) };
};

const uploadAddedPhoto = async (
  id: string, photo: PhotoDraft, skill: string, deps: AddDeps, serverExists?: boolean, sync: AddSyncState = {},
): Promise<AddOutcome> => {
  if (photo.kind !== 'replace') {
    if (sync.photoUploadUnknown && deps.deletePhoto) return deleteUnknownPhoto(id, skill, deps, serverExists, sync.onPhotoUploadUnknown);
    return { ok: true, id, skill, ...(serverExists ? { serverExists } : {}) };
  }
  try {
    await deps.putPhoto(id, photo.photo.base64);
    sync.onPhotoUploadUnknown?.(false);
    return { ok: true, id, skill, ...(serverExists ? { serverExists } : {}) };
  } catch (err) {
    sync.onPhotoUploadUnknown?.(Boolean(sync.photoUploadUnknown || !isDefinitelyNotStored(err)));
    return { ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR, questionSaved: true, skill, ...(serverExists ? { serverExists } : {}) };
  }
};

const patchExisting = async (id: string, draft: AddDraft, photo: PhotoDraft, skill: string, deps: AddDeps, answerLost = false, sync: AddSyncState = {}): Promise<AddOutcome> => {
  try {
    await deps.patchAttempt!(id, toPatchPayload(draft, skill));
  } catch (err) {
    return { ok: false, stage: 'text', message: friendlyError(err, '保存失败，请重试。'), questionSaved: false, serverExists: true, ...(answerLost ? { answerLost: true } : {}) };
  }
  return uploadAddedPhoto(id, photo, draft.topics[0]?.topic.slice(0, 80) || skill, deps, true, sync);
};

const postFresh = async (id: string, draft: AddDraft, photo: PhotoDraft, deps: AddDeps, serverExists?: boolean, sync: AddSyncState = {}): Promise<AddOutcome> => {
  let skill = '未分类';
  try {
    skill = (await deps.postAdded(toPayload(id, draft))).skill;
  } catch (err) {
    const lost = !isDefinitelyNotStored(err);
    return {
      ok: false, stage: 'text', message: friendlyError(err, '保存失败，请重试。'), questionSaved: false,
      answerLost: lost, serverExists: lost ? null : false,
    };
  }
  return uploadAddedPhoto(id, photo, skill, deps, serverExists, sync);
};

const resolveLostAndSave = async (id: string, draft: AddDraft, photo: PhotoDraft, savedSkill: string, deps: AddDeps, sync: AddSyncState = {}): Promise<AddOutcome> => {
  try {
    const found = await deps.getAttempt!(id);
    if (deps.patchAttempt) return patchExisting(id, draft, photo, found.skill || savedSkill, deps, true, sync);
    return uploadAddedPhoto(id, photo, found.skill || savedSkill, deps, true, sync);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return postFresh(id, draft, photo, deps, true, sync);
    return { ok: false, stage: 'text', message: friendlyError(err, '保存失败，请重试。'), questionSaved: false, answerLost: true, serverExists: null };
  }
};

export const saveAddedQuestion = async (
  id: string,
  draft: AddDraft,
  photo: PhotoDraft,
  alreadySaved: boolean,
  deps: AddDeps,
  savedSkill = '未分类',
  sync: AddSyncState = {},
): Promise<AddOutcome> => {
  if (alreadySaved) return uploadAddedPhoto(id, photo, savedSkill, deps, undefined, sync);
  if (sync.serverExists === true && deps.patchAttempt) return patchExisting(id, draft, photo, savedSkill, deps, Boolean(sync.answerLost), sync);
  if (sync.answerLost && sync.serverExists === null && deps.getAttempt) return resolveLostAndSave(id, draft, photo, savedSkill, deps, sync);
  return postFresh(id, draft, photo, deps, undefined, sync);
};

const sameSavedDraft = (found: AttemptRow, draft: AddDraft): boolean => {
  const student = draft.kind === 'saved' ? '' : draft.student;
  const err = draft.kind === 'wrong' ? draft.err : '';
  const foundTopics = (found as AttemptRow & { topics?: number[] }).topics;
  const topicsMatch = !foundTopics || (foundTopics.length === draft.topics.length && draft.topics.every((t) => foundTopics.includes(t.id)));
  return found.subject === draft.subject && found.day === draft.day
    && found.student === student && found.correct === draft.correct
    && found.err === err && (found.added ?? (found.right ? 'right' : 'wrong')) === draft.kind && topicsMatch;
};

const savedMessage = (found: AttemptRow, draft?: AddDraft): string => {
  if (!draft) return `这道题已经保存了：「${found.question}」。`;
  const pageQ = draft.question.trim();
  if (pageQ && found.question.trim() !== pageQ) return `这道题已保存的是旧内容：「${found.question}」，你后来改的「${pageQ}」没有保存。`;
  if (!sameSavedDraft(found, draft)) return `这道题已经保存了：「${found.question}」，但后来改的内容没有保存。`;
  return `这道题已经保存了：「${found.question}」。`;
};

export const cancelAfterLostAnswer = async (
  id: string,
  getAttemptFn: (attemptId: string) => Promise<AttemptRow>,
  draft?: AddDraft,
): Promise<{ stored: boolean | null; message: string }> => {
  try {
    return { stored: true, message: savedMessage(await getAttemptFn(id), draft) };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return { stored: false, message: '这道题没有保存。' };
    return { stored: null, message: '没法确认这道题是否已保存，已刷新列表。' };
  }
};
