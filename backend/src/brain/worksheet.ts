import { givesAnswer, type Entry, type PracticeItem, type Subject } from '@tutor/shared';
import type { BrainDeps } from './call';
import { makePractice } from './practice';
import type { Mistake } from './prompts';

export type WorksheetOptions = {
  subject: Subject; count?: number; difficulty?: 'basic' | 'medium' | 'challenge' | 'progressive'; requirements?: string;
  includeSummary?: boolean; includeHints?: boolean; includeExamples?: boolean;
  usePitfalls?: boolean; useMistakes?: boolean; useMethods?: boolean;
};
export type FrontMatter = { title: string; body: string };
const labelOf = (entry: Entry) => entry.topic.split('\n')[0].slice(0, 80);
const safeMethod = (entry: Entry, items: readonly PracticeItem[]) => entry.note.split(/[。！？\n]/)
  .filter(line => line.trim() && !/[=＝]/.test(line) && !items.some(item => givesAnswer(line, item.answer, `${item.q_zh} ${item.q_en}`)))
  .join('。').slice(0, 600);

export const worksheetIntro = (entries: readonly Entry[], options: WorksheetOptions, items: readonly PracticeItem[] = []): FrontMatter[] => [
  ...(options.includeSummary ? [{ title: '知识点总结', body: entries.map(k => [k.topic,
    options.useMethods && safeMethod(k, items), options.usePitfalls && k.pitfalls ? `提醒：${k.pitfalls}` : ''].filter(Boolean).join('\n')).join('\n\n') }] : []),
  ...(options.includeHints ? [{ title: '解题方法提示', body: entries.map(k => `${labelOf(k)}：${safeMethod(k, items) || '先找出已知条件，再想一想这个知识点的解题步骤。'}`).join('\n\n') }] : []),
  ...(options.includeExamples ? entries.filter(k => k.note.trim()).map(k => ({ title: `示例讲解 · ${labelOf(k)}`, body: k.note })) : []),
];

export const makeWorksheet = async (deps: BrainDeps, entries: readonly Entry[], options: WorksheetOptions,
  mistakes: readonly (Mistake & { knowledgeId?: number })[]) => {
  const count = options.count ?? 6;
  const batches = [];
  for (const [index, entry] of entries.entries()) {
    const amount = Math.floor(count / entries.length) + Number(index < count % entries.length);
    const focus = ['[Knowledge worksheet]', entry.topic, options.useMethods ? entry.note : '', options.usePitfalls ? `易错点：${entry.pitfalls}` : ''].filter(Boolean).join('\n');
    for (let offset = 0; offset < amount; offset += 6) {
      const set = await makePractice(deps, { subject: options.subject, skill: labelOf(entry), focus: `${focus}\n[Worksheet batch ${offset}]`,
        avoidQuestions: batches.filter(b => b.entry.id === entry.id).flatMap(b => b.set.items.map(it => options.subject === 'english' ? it.q_en || it.q_zh : it.q_zh || it.q_en)),
        count: Math.min(6, amount - offset), difficulty: options.difficulty, requirements: options.requirements,
        mistakes: options.useMistakes ? mistakes.filter(m => m.knowledgeId === entry.id) : undefined });
      batches.push({ entry, set });
    }
  }
  const items = batches.flatMap(({ set, entry }) => set.items.map(item => ({ ...item, knowledgeId: entry.id, topic: labelOf(entry) })));
  return { ...batches[0].set, skill: entries.length === 1 ? labelOf(entries[0]) : '知识库综合练习', items, tip: null,
    intro: worksheetIntro(entries, options, items) };
};
