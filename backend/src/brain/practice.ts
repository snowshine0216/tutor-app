// Six practice questions, levels 1–6, from a skill or a mistake (prototype pracPrompt + fixItem).
import type { PracticeItem } from '@tutor/shared';
import { callAndParse, FriendlyError, newId, type BrainDeps } from './call';
import { practicePrompt, type PracticeSource } from './prompts';
import { parsePractice } from './parse';

export type PracticeSet = { setId: string; subject: 'math' | 'english'; skill: string; items: PracticeItem[]; model: string };

const MIN_ITEMS = 3;

export const makePractice = async (d: BrainDeps, src: PracticeSource): Promise<PracticeSet> => {
  const setId = newId();
  const items = await callAndParse(d, { prompt: practicePrompt(src) }, parsePractice, { purpose: 'practice', ref: setId });
  if (items.length < MIN_ITEMS) throw new FriendlyError('no_items', `Only ${items.length} usable practice items`);
  return { setId, subject: src.subject, skill: src.skill, items, model: d.provider.model };
};
