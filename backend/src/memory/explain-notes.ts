// The notes block and full request path for explaining a sheet without touching a database (F08, D27).
import type { Entry, Subject } from '@tutor/shared';
import type { BrainDeps } from '../brain/call';
import { explainItems, type Explanation } from '../brain/explain';
import { notePicker } from '../brain/pick';
import type { ExplainInput } from '../brain/prompts';
import { explainContext } from './note-prompt';
import { chooseForItems, type ChosenNotes } from './notes';

export type ExplainSheetInput = {
  entries: readonly Entry[];
  subject: Subject;
  worksheetId: string;
  items: readonly ExplainInput[];
};

export type ExplainSheetResult = {
  chosen: ChosenNotes[];
  context: string;
  explanations: Explanation[];
};

/** Same path as POST /api/explain without touching a database. */
export const explainSheet = async (d: BrainDeps, input: ExplainSheetInput): Promise<ExplainSheetResult> => {
  const chosen = await chooseForItems(input.entries, input.subject, input.items, notePicker(d, input.worksheetId));
  const context = explainContext(chosen, d.profile?.pack);
  const items = input.items.map(({ options: _o, ...it }) => it); // the choices only help choose the note (F08)
  const explanations = await explainItems(d, { subject: input.subject, worksheetId: input.worksheetId, items, context });
  return { chosen, context, explanations };
};
