// The notes block of an explain prompt: an item sent with a knowledgeId gets that note (no page sends
// one yet), the others are picked, each on its own (F08).
import type { GradePack, Subject } from '@tutor/shared';
import type { Picker } from '../brain/pick';
import type { Db } from '../store/db';
import { listKnowledge } from './knowledge';
import { explainContext } from './note-prompt';
import { chooseForItems } from './notes';

type Item = { question: string; options?: readonly string[]; skill?: string; knowledgeId?: number };

export const explainNotes = async (db: Db, subject: Subject, items: readonly Item[], pick: Picker, pack: GradePack) =>
  explainContext(await chooseForItems(listKnowledge(db), subject, items, pick), pack);
