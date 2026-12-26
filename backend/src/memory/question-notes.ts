// T128: chosen knowledge notes for one question, remembered per lesson/chat (N3) and safe on failure (N4).
import type { Entry, Subject } from '@tutor/shared';
import type { Picker } from '../brain/pick';
import { chooseForItems, type ChosenNotes } from './notes';

/** Per-question pick limit when she is waiting (N4): shorter than 检查 (10 s). */
export const QUESTION_PICK_MS = 4_000;
/** Empty result when no note can be fetched; never cached so a later turn can retry. */
export const EMPTY_NOTES: ChosenNotes = { via: 'none', notes: [] };

export type QuestionNoteCache = Map<string, Promise<ChosenNotes>>;
/** One question of a checked sheet; id is its 1-based position. The same key for the explanation and get_method. */
export const sheetNoteKey = (worksheetId: string, id: number): string => `sheet:${worksheetId}:${id}`;

export type QuestionItem = {
  key: string; subject: Subject; question: string;
  options?: readonly string[]; skill?: string; knowledgeId?: number;
};
type QuestionNoteSources = {
  entries: () => readonly Entry[];
  picker: () => Picker | undefined;
};

// A second check of one photo can read or order the questions differently, so the words count too.
const slotOf = ({ key, question }: QuestionItem) => `${key} ${question}`;

type PickOutcome = { chosen: ChosenNotes; cacheable: boolean };
const FAILED: PickOutcome = { chosen: EMPTY_NOTES, cacheable: false };

const linkedOf = (entries: readonly Entry[], { subject, knowledgeId }: QuestionItem) =>
  entries.find((e) => e.subject === subject && e.id === knowledgeId);

// The picker answers the questions without a link, in order. One without an answer fell back to the keyword search.
const trackFallback = (base: Picker, open: readonly QuestionItem[]) => {
  const missed = new Set<string>();
  const watched: Picker = async (subject, notes, items) => {
    const answers = await base(subject, notes, items);
    open.filter((_, k) => answers?.[k] === undefined).forEach((it) => missed.add(slotOf(it)));
    return answers;
  };
  return { watched, missed };
};

const NO_PICK: Picker = async () => undefined;

// All items are of one subject (one question, or the questions of one sheet).
const pickAll = async ({ entries, picker }: QuestionNoteSources, items: readonly QuestionItem[]): Promise<PickOutcome[]> => {
  try {
    const all = entries();
    const open = items.filter((it) => !linkedOf(all, it));
    const base = open.length ? picker() : NO_PICK;
    if (!base) return items.map(() => FAILED);
    const { watched, missed } = trackFallback(base, open);
    const chosen = await chooseForItems(all, items[0].subject, items, watched);
    return items.map((it, k) => ({ chosen: chosen[k] ?? EMPTY_NOTES, cacheable: !missed.has(slotOf(it)) }));
  } catch {
    return items.map(() => FAILED);
  }
};

const remember = (cache: QuestionNoteCache, key: string, outcome: Promise<PickOutcome>): Promise<ChosenNotes> => {
  const pending = outcome.then(({ chosen, cacheable }) => {
    if (!cacheable && cache.get(key) === pending) cache.delete(key);
    return chosen;
  });
  cache.set(key, pending);
  return pending;
};

// She never waits longer than her own limit for a pick that a background explanation started (N4).
const joined = (saved: Promise<ChosenNotes>, sources: QuestionNoteSources, item: QuestionItem) => new Promise<ChosenNotes>((resolve) => {
  const search = () => pickAll({ ...sources, picker: () => NO_PICK }, [item]).then(([r]) => resolve(r.chosen));
  const timer = setTimeout(() => { void search(); }, QUESTION_PICK_MS);
  void saved.then((chosen) => { clearTimeout(timer); resolve(chosen); });
});

/** Resolve one question's notes once in `cache`; failed fetches return a safe fallback without sticking. */
export const questionNotes = (
  cache: QuestionNoteCache, sources: QuestionNoteSources, item: QuestionItem,
): Promise<ChosenNotes> => {
  const saved = cache.get(slotOf(item));
  return saved ? joined(saved, sources, item) : remember(cache, slotOf(item), pickAll(sources, [item]).then(([r]) => r));
};

/** The questions of one sheet, picked together through the same cache, so asking about one later makes no second pick (N3). */
export const sheetNotes = (
  cache: QuestionNoteCache, sources: QuestionNoteSources, items: readonly QuestionItem[],
): Promise<ChosenNotes[]> => {
  const open = items.filter((it) => !cache.has(slotOf(it)));
  const picks = open.length ? pickAll(sources, open) : Promise.resolve([]);
  open.forEach((it, k) => { void remember(cache, slotOf(it), picks.then((r) => r[k])); });
  return Promise.all(items.flatMap((it) => cache.get(slotOf(it)) ?? []));
};
