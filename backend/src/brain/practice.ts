// Practice questions, levels 1–6, from a skill or a mistake (prototype pracPrompt + fixItem).
import { practiceDiversity, type PracticeItem, type Subject, type Tip } from '@tutor/shared';
import { callAndParse, FriendlyError, newId, type BrainDeps } from './call';
import { practicePrompt, type PracticeSource } from './prompts';
import { parsePractice } from './parse';

export type PracticeSet = { setId: string; subject: Subject; skill: string; items: PracticeItem[]; tip: Tip | null; model: string };

const difficultyIssues = (items: readonly PracticeItem[], src: PracticeSource): string[] => {
  if (!src.difficulty || src.difficulty === 'progressive') return [];
  const levels = { basic: [1, 2], medium: [3, 4], challenge: [5, 6] }[src.difficulty];
  return items.every(it => levels.includes(it.level)) ? [] : [`每道题的难度必须是 ${levels.join(' 或 ')}`];
};

const worksheetIssues = (items: readonly PracticeItem[], src: PracticeSource): string[] => [
  ...difficultyIssues(items, src),
  ...(items.length < (src.count ?? 6) ? [`需要 ${src.count ?? 6} 道可用题目，这次只有 ${items.length} 道`] : []),
  ...(items.some(it => src.avoidQuestions?.includes(src.subject === 'english' ? it.q_en || it.q_zh : it.q_zh || it.q_en)) ? ['不要重复本卷已有的题目'] : []),
  ...Array.from({ length: Math.ceil(items.length / 6) }, (_, i) => practiceDiversity(items.slice(i * 6, i * 6 + 6), src.skill, src.subject)).flat(),
];

export const makePractice = async (d: BrainDeps, src: PracticeSource): Promise<PracticeSet> => {
  const setId = newId();
  const prompt = practicePrompt(src);
  const meta = { purpose: 'practice', ref: setId };
  const parse = (raw: string) => parsePractice(raw, src.count ?? 6);
  let result = await callAndParse(d, { prompt }, parse, meta);
  const issues = worksheetIssues(result.items, src);
  if (issues.length) {
    result = await callAndParse(d, { prompt: `${prompt}\nThe previous set failed worksheet variety: ${issues.join('。')}. Replace it with a varied set. Change the task form and the unknown, not just names or numbers.` }, parse, meta);
  }
  const { items, tip } = result;
  const repeated = worksheetIssues(items, src);
  if (repeated.length) throw new FriendlyError('no_items', repeated.join('。'));
  return { setId, subject: src.subject, skill: src.skill, items, tip, model: d.provider.model };
};
