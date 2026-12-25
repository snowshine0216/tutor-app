// T128: chosen knowledge notes for one question, remembered per lesson/chat (N3) and safe on failure (N4).
import type { Entry, Subject } from '@tutor/shared';
import type { Picker } from '../brain/pick';
import { chooseForItems, type ChosenNotes } from './notes';

/** Per-question pick limit when she is waiting (N4): shorter than 检查 (10 s). */
export const QUESTION_PICK_MS = 4_000;
/** Empty result when no note can be fetched; never cached so a later turn can retry. */
export const EMPTY_NOTES: ChosenNotes = { via: 'none', notes: [] };

export type QuestionNoteCache = Map<string, Promise<ChosenNotes>>;
export type QuestionItem = {
  key: string; subject: Subject; question: string;
  options?: readonly string[]; skill?: string; knowledgeId?: number;
};
type QuestionNoteSources = {
  entries: () => readonly Entry[];
  picker: () => Picker | undefined;
};

type PickOutcome = { chosen: ChosenNotes; cacheable: boolean };

const linkedOf = (entries: readonly Entry[], { subject, knowledgeId }: QuestionItem) =>
  entries.find((e) => e.subject === subject && e.id === knowledgeId);

const trackFallback = (base: Picker) => {
  const missed = new Set<'yes'>();
  const watched: Picker = async (subject, notes, items) => {
    const answers = await base(subject, notes, items);
    if (!answers || answers[0] === undefined) missed.add('yes');
    return answers;
  };
  return { watched, fellBack: () => missed.has('yes') };
};

const pickOnce = async ({ entries, picker }: QuestionNoteSources, item: QuestionItem): Promise<PickOutcome> => {
  try {
    const all = entries();
    const linked = linkedOf(all, item);
    if (linked) return { chosen: { via: 'link', notes: [linked] }, cacheable: true };
    const base = picker();
    if (!base) return { chosen: EMPTY_NOTES, cacheable: false };
    const { watched, fellBack } = trackFallback(base);
    const [chosen] = await chooseForItems(all, item.subject, [item], watched);
    return { chosen: chosen ?? EMPTY_NOTES, cacheable: !fellBack() };
  } catch {
    return { chosen: EMPTY_NOTES, cacheable: false };
  }
};

/** Resolve one question's notes once in `cache`; failed fetches return a safe fallback without sticking. */
export const questionNotes = (
  cache: QuestionNoteCache, sources: QuestionNoteSources, item: QuestionItem,
): Promise<ChosenNotes> => {
  const saved = cache.get(item.key);
  if (saved) return saved;
  const pending = pickOnce(sources, item).then(({ chosen, cacheable }) => {
    if (!cacheable && cache.get(item.key) === pending) cache.delete(item.key);
    return chosen;
  });
  cache.set(item.key, pending);
  return pending;
};
