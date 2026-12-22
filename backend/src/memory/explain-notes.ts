// The notes block of an explain prompt: each item is looked up on its own (question, skill, link).
import type { Subject } from '@tutor/shared';
import type { Db } from '../store/db';
import { listKnowledge } from './knowledge';
import { explainContext } from './note-prompt';
import { chooseNotes } from './notes';

type Item = { question: string; skill?: string; knowledgeId?: number };

export const explainNotes = (db: Db, subject: Subject, items: readonly Item[]) => {
  const entries = listKnowledge(db);
  return explainContext(items.map(({ question, skill, knowledgeId }) =>
    chooseNotes(entries, { subject, question, skill, knowledgeId })));
};
