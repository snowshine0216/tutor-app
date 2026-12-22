// F08: which knowledge notes each explained question gets: its saved link, else the model's pick (which may be none),
// else, when the pick fails, the best keyword matches of its subject. Photo pages keep knowledge.ts teachingContext.
import type { Entry, Subject } from '@tutor/shared';
import type { Picker } from '../brain/pick';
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
/** The question with its printed choices, added only when it does not already list them. One-word options are choices. */
const withChoices = ({ question, options = [] }: Asked) => {
  if (!options.length || lists(question, options)) return question;
  const words = options.length > 1 && options.every((o) => /^[\p{L}'-]+$/u.test(o));
  const offered = words ? `(${options.join(' / ')})` : options.join(' ');
  return [question, offered].filter(Boolean).join(' ');
};

const picked = (own: readonly Entry[], ids: readonly number[]): ChosenNotes => {
  const notes = ids.flatMap((id) => own.filter((e) => e.id === id));
  return { via: notes.length ? 'pick' : 'none', notes };
};

/** The questions of one explain request: those without a saved link are put to the picker together. */
export const chooseForItems = async (
  entries: readonly Entry[], subject: Subject, items: readonly Asked[], pick: Picker,
): Promise<ChosenNotes[]> => {
  const shown = items.map((it) => ({ ...it, question: withChoices(it) }));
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
