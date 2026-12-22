// F08: which knowledge notes a question gets. A linked question gets its own note; an explanation then asks the
// model to pick; everything else, and a failed pick, gets the best keyword matches of its subject; otherwise none.
import type { Entry, Subject } from '@tutor/shared';
import type { Picker } from '../brain/pick';
import type { Db } from '../store/db';
import { listKnowledge } from './knowledge';
import { searchNotes, type NoteQuery } from './note-rank';

type NoteRequest = NoteQuery & { subject: Subject; knowledgeId?: number };
export type ChosenNotes = { via: 'link' | 'pick' | 'search' | 'none'; notes: Entry[] };

export const chooseNotes = (entries: readonly Entry[], { subject, knowledgeId, ...query }: NoteRequest): ChosenNotes => {
  const own = entries.filter((e) => e.subject === subject);
  const linked = own.find((e) => e.id === knowledgeId); // a deleted or other-subject id is no link
  if (linked) return { via: 'link', notes: [linked] };
  const notes = searchNotes(own, query);
  return { via: notes.length ? 'search' : 'none', notes };
};

const EDGE = '[\\p{Script=Latin}\\p{N}]';
// Between two printed choices there is only punctuation, "or" or a choice letter ("A." "B)").
const BETWEEN = '(?:[^\\p{L}\\p{N}]|or\\b|还是|[A-H][.)、])+';
const literal = (s: string) => s.normalize('NFKC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lists = (question: string, options: readonly string[]) =>
  new RegExp(`(?<!${EDGE})${options.map(literal).join(BETWEEN)}(?!${EDGE})`, 'iu').test(question.normalize('NFKC'));

type Asked = Omit<NoteRequest, 'subject'> & { options?: readonly string[] };
/** The question with its printed choices, added only when it does not already list them. */
const withChoices = (subject: Subject, { question, options = [] }: Asked) =>
  (options.length && !lists(question, options) ? screenQuestion(subject, { sentence: question, options }) : question);

const picked = (own: readonly Entry[], ids: readonly number[]): ChosenNotes => {
  const notes = ids.flatMap((id) => own.filter((e) => e.id === id));
  return { via: notes.length ? 'pick' : 'none', notes };
};

/** The questions of one explain request: those without a saved link are put to the picker together. */
export const chooseForItems = async (
  entries: readonly Entry[], subject: Subject, items: readonly Asked[], pick: Picker,
): Promise<ChosenNotes[]> => {
  const shown = items.map((it) => ({ ...it, question: withChoices(subject, it) }));
  const own = entries.filter((e) => e.subject === subject);
  const open = items.flatMap((it, k) => (own.some((e) => e.id === it.knowledgeId) ? [] : [k]));
  const asked = open.map((k) => ({ question: shown[k].question, skill: shown[k].skill }));
  const offered = own.map(({ id, topic, note }) => ({ id, title: topic, body: note }));
  const answers = own.length && open.length ? await pick(subject, offered, asked) : undefined;
  return shown.map((it, k) => {
    const ids = answers?.[open.indexOf(k)];
    return ids ? picked(own, ids) : chooseNotes(entries, { ...it, subject });
  });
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
