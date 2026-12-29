import type { Subject } from '@tutor/shared';
import { ApiError, type AddedKind, type AttemptRow } from '../api';
import { friendlyError } from './attempt-api';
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
  getAttempt?: (id: string) => Promise<AttemptRow & { topics?: number[] }>;
  patchAttempt?: (id: string, body: Record<string, unknown>) => Promise<{ saved: 1 }>;
};

type AddSyncState = { answerLost?: boolean; serverExists?: boolean | null };

type AddOutcome =
  | { ok: true; id: string; skill: string; serverExists?: boolean }
  | { ok: false; stage: 'text' | 'photo'; message: string; questionSaved: boolean; skill?: string; answerLost?: boolean; serverExists?: boolean | null };

const isLostError = (err: unknown): boolean =>
  err instanceof TypeError || (err instanceof Error && /failed to fetch|load failed|network\s?error|fetch failed/i.test(err.message));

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

const uploadAddedPhoto = async (id: string, photo: PhotoDraft, skill: string, deps: AddDeps, serverExists?: boolean): Promise<AddOutcome> => {
  if (photo.kind !== 'replace') return { ok: true, id, skill, ...(serverExists ? { serverExists } : {}) };
  try {
    await deps.putPhoto(id, photo.photo.base64);
    return { ok: true, id, skill, ...(serverExists ? { serverExists } : {}) };
  } catch {
    return { ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR, questionSaved: true, skill, ...(serverExists ? { serverExists } : {}) };
  }
};

const patchExisting = async (id: string, draft: AddDraft, photo: PhotoDraft, skill: string, deps: AddDeps): Promise<AddOutcome> => {
  try {
    await deps.patchAttempt!(id, toPatchPayload(draft, skill));
  } catch (err) {
    return { ok: false, stage: 'text', message: friendlyError(err, '保存失败，请重试。'), questionSaved: false, serverExists: true };
  }
  return uploadAddedPhoto(id, photo, draft.topics[0]?.topic.slice(0, 80) || skill, deps, true);
};

const postFresh = async (id: string, draft: AddDraft, photo: PhotoDraft, deps: AddDeps, serverExists?: boolean): Promise<AddOutcome> => {
  let skill = '未分类';
  try {
    skill = (await deps.postAdded(toPayload(id, draft))).skill;
  } catch (err) {
    const lost = isLostError(err);
    return {
      ok: false, stage: 'text', message: friendlyError(err, '保存失败，请重试。'), questionSaved: false,
      ...(lost ? { answerLost: true, serverExists: null } : {}),
    };
  }
  return uploadAddedPhoto(id, photo, skill, deps, serverExists);
};

const resolveLostAndSave = async (id: string, draft: AddDraft, photo: PhotoDraft, savedSkill: string, deps: AddDeps): Promise<AddOutcome> => {
  try {
    const found = await deps.getAttempt!(id);
    if (deps.patchAttempt) return patchExisting(id, draft, photo, found.skill || savedSkill, deps);
    return uploadAddedPhoto(id, photo, found.skill || savedSkill, deps, true);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return postFresh(id, draft, photo, deps, true);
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
  if (alreadySaved) return uploadAddedPhoto(id, photo, savedSkill, deps);
  if (sync.serverExists === true && deps.patchAttempt) return patchExisting(id, draft, photo, savedSkill, deps);
  if (sync.answerLost && sync.serverExists === null && deps.getAttempt) return resolveLostAndSave(id, draft, photo, savedSkill, deps);
  return postFresh(id, draft, photo, deps);
};

export const cancelAfterLostAnswer = async (
  id: string,
  getAttemptFn: (attemptId: string) => Promise<AttemptRow>,
): Promise<{ stored: boolean | null; message: string }> => {
  try {
    const found = await getAttemptFn(id);
    return { stored: true, message: `这道题已经保存了：「${found.question}」。` };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return { stored: false, message: '这道题没有保存。' };
    return { stored: null, message: '没法确认这道题是否已保存，已刷新列表。' };
  }
};
