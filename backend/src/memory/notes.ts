// F08: which knowledge notes one question gets. A linked question gets its own note; otherwise the best keyword
// matches of its subject; otherwise none. notesFor reads the database, the rest is pure.
import type { Entry, Subject } from '@tutor/shared';
import type { Db } from '../store/db';
import { listKnowledge } from './knowledge';
import { searchNotes, type NoteQuery } from './note-rank';

type NoteRequest = NoteQuery & { subject: Subject; knowledgeId?: number };
export type ChosenNotes = { via: 'link' | 'search' | 'none'; notes: Entry[] };

export const chooseNotes = (entries: readonly Entry[], { subject, knowledgeId, ...query }: NoteRequest): ChosenNotes => {
  const own = entries.filter((e) => e.subject === subject);
  const linked = own.find((e) => e.id === knowledgeId); // a deleted or other-subject id is no link
  if (linked) return { via: 'link', notes: [linked] };
  const notes = searchNotes(own, query);
  return { via: notes.length ? 'search' : 'none', notes };
};

export const notesFor = (db: Db, request: NoteRequest) => chooseNotes(listKnowledge(db), request);

type Shown = { sentence: string; meaning?: string; options?: readonly string[] };
// One-word options are choices ("a / an"); maths is often printed in English, so its Chinese meaning helps.
export const screenQuestion = (subject: Subject, { sentence, meaning = '', options = [] }: Shown): string => {
  const words = options.every((o) => /^[\p{L}'-]+$/u.test(o));
  const offered = words && options.length > 1 ? `(${options.join(' / ')})` : options.join(' ');
  return [sentence, offered, subject === 'math' ? meaning : ''].filter(Boolean).join(' ');
};

/** Her words are added to the question only when the question alone finds nothing; never searched by themselves. */
export const notesForTurn = (db: Db, subject: Subject, screen: string, words: string): ChosenNotes => {
  const alone = notesFor(db, { subject, question: screen });
  return alone.notes.length ? alone : notesFor(db, { subject, question: `${screen} ${words}` });
};
