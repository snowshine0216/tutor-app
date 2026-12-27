// R1: find the knowledge note for one teaching-talk item using today's search unchanged.
// Uses chooseForItems (linked -> picker -> keyword search -> none); failure or lateness gives none.
import type { Entry, Subject, TeachNote } from '@tutor/shared';
import type { Picker } from '../brain/pick';
import { chooseForItems } from '../memory/notes';
import { toTeachNote, withTimeout } from './lookup';

const DEFAULT_FIND_MS = 12_000;

type FindNoteItem = {
  question: string;
  options?: readonly string[];
  skill?: string;
  knowledgeId?: number;
};

type FindNoteDeps = {
  entries: () => readonly Entry[];
  pick: Picker;
  timeoutMs?: number;
};

type FoundNote = {
  via: 'link' | 'pick' | 'search' | 'none';
  note: TeachNote | null;
};

const NONE: FoundNote = { via: 'none', note: null };

export const findNoteForItem = async (
  deps: FindNoteDeps,
  subject: Subject,
  item: FindNoteItem,
): Promise<FoundNote> => {
  const run = Promise.resolve().then(async (): Promise<FoundNote> => {
    const [chosen] = await chooseForItems(deps.entries(), subject, [item], deps.pick);
    const first = chosen?.notes[0];
    if (!chosen || !first) return NONE;
    return { via: chosen.via, note: toTeachNote(first) };
  });
  return withTimeout(run, deps.timeoutMs ?? DEFAULT_FIND_MS, NONE).catch(() => NONE);
};
