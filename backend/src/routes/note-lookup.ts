// T128 (N1–N4): per-lesson or per-chat NoteLookup backed by questionNotes and the 4 s practice picker.
import type { ServerDeps } from '../figures/feature';
import { notePicker } from '../brain/pick';
import { listKnowledge } from '../memory/knowledge';
import { QUESTION_PICK_MS, questionNotes, type QuestionNoteCache } from '../memory/question-notes';
import type { NoteLookup } from '../voice/tools/get-method';
import { brainDeps } from './grade';

const practicePicker = (deps: ServerDeps, ref: string) => () => {
  try { return notePicker(brainDeps(deps, 'practice'), ref, { limitMs: QUESTION_PICK_MS, totalMs: QUESTION_PICK_MS }); }
  catch { return undefined; }
};

export const noteLookup = (deps: ServerDeps, cache: QuestionNoteCache, ref: string): NoteLookup => (item) =>
  questionNotes(cache, { entries: () => listKnowledge(deps.db), picker: practicePicker(deps, ref) }, item);
