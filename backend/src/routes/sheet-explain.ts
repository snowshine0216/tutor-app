// D28 + T128 (N3): the background explanation of a 说话 homework sheet. Its note picks go through the chat's cache,
// so get_method on one of these questions reuses them.
import type { Subject } from '@tutor/shared';
import { explainItems } from '../brain/explain';
import { notePicker } from '../brain/pick';
import type { ExplainInput } from '../brain/prompts';
import type { ServerDeps } from '../figures/feature';
import { listKnowledge } from '../memory/knowledge';
import { explainContext } from '../memory/note-prompt';
import { sheetNoteKey, sheetNotes, type QuestionNoteCache } from '../memory/question-notes';
import { brainDeps } from './grade';

/** ids: the 1-based position of each item on the sheet. */
export const sheetExplainer = (deps: ServerDeps, cache: QuestionNoteCache) =>
  async (subject: Subject, items: ExplainInput[], worksheetId: string, ids: readonly number[] = items.map((_, i) => i + 1)) => {
    const d = brainDeps(deps, 'practice');
    const sources = { entries: () => listKnowledge(deps.db), picker: () => notePicker(d, worksheetId) };
    const asked = items.map((it, k) => ({ ...it, subject, key: sheetNoteKey(worksheetId, ids[k]) }));
    return explainItems(d, { subject, items, worksheetId, context: explainContext(await sheetNotes(cache, sources, asked)) });
  };
