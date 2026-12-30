// R4: look-again note search during a teaching talk.
// Searches with her question or stuck step (never the whole sheet question), max 4 s, failure = no note, cached per talk.
import type { Entry, Subject, TeachNote } from '@tutor/shared';
import { searchNotes } from '../memory/note-rank';

export const LOOK_AGAIN_MS = 4_000;

export type LookAgainDeps = {
  entries: () => readonly Entry[];
  search?: (subject: Subject, query: string) => Promise<Entry | null>;
  timeoutMs?: number;
};

export const toTeachNote = (e: Entry): TeachNote => ({
  id: e.id,
  topic: e.topic,
  state: e.state,
  note: e.note,
  ...(e.pitfalls ? { pitfalls: e.pitfalls } : {}),
});

const defaultSearch = async (entries: () => readonly Entry[], subject: Subject, query: string): Promise<Entry | null> => {
  const own = entries().filter((e) => e.subject === subject);
  return searchNotes(own, { question: query })[0] ?? null;
};

export const withTimeout = <T>(work: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });

export const lookAgain = async (
  deps: LookAgainDeps,
  subject: Subject,
  query: string,
  cache: Map<string, TeachNote | null>,
): Promise<TeachNote | null> => {
  const key = query.trim();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key) ?? null;
  const run = Promise.resolve().then(() => (deps.search ? deps.search(subject, key) : defaultSearch(deps.entries, subject, key)));
  const found = await withTimeout(run, Math.min(deps.timeoutMs ?? LOOK_AGAIN_MS, LOOK_AGAIN_MS), null).catch(() => null);
  const note = found ? toTeachNote(found) : null;
  cache.set(key, note);
  return note;
};
