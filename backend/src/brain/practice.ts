// Six practice questions, levels 1–6, from a skill or a mistake (prototype pracPrompt + fixItem).
import { practiceDiversity, type PracticeItem, type Subject, type Tip } from '@tutor/shared';
import { callAndParse, FriendlyError, newId, type BrainDeps } from './call';
import { practicePrompt, type PracticeSource } from './prompts';
import { parsePractice } from './parse';

export type PracticeSet = { setId: string; subject: Subject; skill: string; items: PracticeItem[]; tip: Tip | null; model: string };

const REQUIRED_ITEMS = 6;

const worksheetIssues = (items: readonly PracticeItem[], src: PracticeSource): string[] => [
  ...(items.length < REQUIRED_ITEMS ? [`需要 6 道可用题目，这次只有 ${items.length} 道`] : []),
  ...practiceDiversity(items, src.skill, src.subject),
];

export const makePractice = async (d: BrainDeps, src: PracticeSource): Promise<PracticeSet> => {
  const setId = newId();
  const prompt = practicePrompt(src);
  const meta = { purpose: 'practice', ref: setId };
  let result = await callAndParse(d, { prompt }, parsePractice, meta);
  const issues = worksheetIssues(result.items, src);
  if (issues.length) {
    result = await callAndParse(d, { prompt: `${prompt}\nThe previous set failed worksheet variety: ${issues.join('。')}. Replace it with a varied set. Change the task form and the unknown, not just names or numbers.` }, parsePractice, meta);
  }
  const { items, tip } = result;
  const repeated = worksheetIssues(items, src);
  if (repeated.length) throw new FriendlyError('no_items', repeated.join('。'));
  return { setId, subject: src.subject, skill: src.skill, items, tip, model: d.provider.model };
};
