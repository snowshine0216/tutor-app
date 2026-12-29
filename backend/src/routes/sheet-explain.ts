// D28 + T128 (N3): the background explanation of a 说话 homework sheet. Its note picks go through the chat's cache,
// so get_method on one of these questions reuses them.
import type { ResolvedProfile, Subject } from '@tutor/shared';
import { explainItems } from '../brain/explain';
import { notePicker } from '../brain/pick';
import type { ExplainInput } from '../brain/prompts';
import type { ServerDeps } from '../figures/feature';
import { listKnowledge } from '../memory/knowledge';
import { explainContext } from '../memory/note-prompt';
import { sheetNotes, type QuestionNoteCache } from '../memory/question-notes';
import { sheetQuestion } from '../voice/tools/get-method';
import { brainDeps } from './grade';

export const sheetExplainer = (deps: ServerDeps, cache: QuestionNoteCache, profile: ResolvedProfile) =>
  async (subject: Subject, items: ExplainInput[], worksheetId: string) => {
    const d = brainDeps(deps, 'practice', profile);
    const sources = { entries: () => listKnowledge(deps.db), picker: () => notePicker(d, worksheetId) };
    const asked = items.map((it, k) => sheetQuestion(`explain:${worksheetId}:${k + 1}`, subject, it));
    return explainItems(d, { subject, items, worksheetId, context: explainContext(await sheetNotes(cache, sources, asked), profile.pack) });
  };
