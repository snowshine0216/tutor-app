// T128 (N1–N4): per-lesson or per-chat NoteLookup backed by questionNotes and the 4 s practice picker.
import type { ResolvedProfile } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { notePicker } from '../brain/pick';
import type { Conversation } from '../brain/reading';
import { listKnowledge } from '../memory/knowledge';
import { QUESTION_PICK_MS, questionNotes, type QuestionNoteCache } from '../memory/question-notes';
import type { NoteLookup } from '../voice/tools/get-method';
import { brainDeps } from './grade';

const practicePicker = (deps: ServerDeps, ref: string, profile: ResolvedProfile) => () => {
  try { return notePicker(brainDeps(deps, 'practice', profile), ref, { limitMs: QUESTION_PICK_MS, totalMs: QUESTION_PICK_MS }); }
  catch { return undefined; }
};

export const noteLookup = (deps: ServerDeps, cache: QuestionNoteCache, ref: string, profile: ResolvedProfile): NoteLookup => (item) =>
  questionNotes(cache, { entries: () => listKnowledge(deps.db), picker: practicePicker(deps, ref, profile) }, item);

/** The notes of one live chat: a 拍照读题 page shares its lesson's cache, 说话 starts an empty one. */
export const chatNotes = (deps: ServerDeps, page: Conversation | undefined, profile: ResolvedProfile) => {
  const cache: QuestionNoteCache = page?.notes ?? new Map();
  return { cache, notes: noteLookup(deps, cache, page?.lesson.id ?? 'talk', profile) };
};
