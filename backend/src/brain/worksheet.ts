import { exampleTrue, givesAnswer, type Tip, type Entry, type PracticeItem, type Subject } from '@tutor/shared';
import type { BrainDeps } from './call';
import { makePractice } from './practice';
import type { Mistake } from './prompts';

export type WorksheetOptions = {
  subject: Subject; count?: number; difficulty?: 'basic' | 'medium' | 'challenge' | 'progressive'; requirements?: string;
  includeSummary?: boolean; includeHints?: boolean; includeExamples?: boolean;
  usePitfalls?: boolean; useMistakes?: boolean; useMethods?: boolean;
};
export type FrontMatter = { title: string; body: string };
type WorksheetTopic = Pick<Entry, 'topic' | 'note' | 'pitfalls'> & { id?: number };
const labelOf = (entry: WorksheetTopic) => entry.topic.split('\n')[0].slice(0, 80);
const excerpt = (text: string, items: readonly PracticeItem[], example = false) => {
  const parts = [...new Set(text.split(/[。！？\n]/).map(line => line.trim()).filter(Boolean))];
  const leaks = (line: string) => items.some(item => givesAnswer(line, item.answer, `${item.q_zh} ${item.q_en}`));
  return parts.filter(line => (example ? exampleTrue(line) : !/[=＝]/.test(line)) && !leaks(line))
    .slice(0, 3).join('。').slice(0, 180);
};

export const worksheetIntro = (entries: readonly WorksheetTopic[], options: WorksheetOptions, items: readonly PracticeItem[] = [],
  tips = new Map<number | undefined, Tip | null>()): FrontMatter[] => {
  const summary = entries.map(k => {
    const pitfall = options.usePitfalls && excerpt(k.pitfalls, items);
    return [labelOf(k), excerpt(tips.get(k.id)?.zh ?? '', items), pitfall && '提醒：' + pitfall].filter(Boolean).join('\n');
  });
  const hints = entries.map(k => {
    const method = options.useMethods !== false && excerpt(k.note, items);
    const hint = items.find(it => it.knowledgeId === k.id)?.hint_zh;
    const fallback = excerpt(hint ?? '', items) || '先找出已知条件，再想一想解题步骤。';
    return labelOf(k) + '：' + (method || fallback);
  });
  const examples = entries.flatMap(k => {
    const source = tips.get(k.id)?.examples.join('。') || (options.useMethods !== false ? k.note : '');
    const body = excerpt(source, items, true);
    return body ? [{ title: '示例讲解 · ' + labelOf(k), body }] : [];
  });
  return [
    ...(options.includeSummary ? [{ title: '知识点总结', body: summary.join('\n\n') }] : []),
    ...(options.includeHints ? [{ title: '解题方法提示', body: hints.join('\n\n') }] : []),
    ...(options.includeExamples ? examples : []),
  ];
};

export const makeWorksheet = async (deps: BrainDeps, entries: readonly WorksheetTopic[], options: WorksheetOptions,
  mistakes: readonly (Mistake & { knowledgeId?: number })[]) => {
  const count = options.count ?? 6;
  const batches = [];
  const previous: string[] = [];
  for (const [index, entry] of entries.entries()) {
    const amount = Math.floor(count / entries.length) + Number(index < count % entries.length);
    const sources = mistakes.filter(m => m.knowledgeId === entry.id);
    const focus = ['[Knowledge worksheet]', entry.topic, options.useMethods !== false ? entry.note : '', options.usePitfalls ? `易错点：${entry.pitfalls}` : ''].filter(Boolean).join('\n');
    for (let offset = 0; offset < amount; offset += 6) {
      const set = await makePractice(deps, { subject: options.subject, skill: labelOf(entry), focus: `${focus}\n[Worksheet batch ${previous.length}]`,
        avoidQuestions: [...previous],
        count: Math.min(6, amount - offset), difficulty: options.difficulty, requirements: options.requirements,
        mistakes: entry.id ? (options.useMistakes ? sources : undefined) : sources.slice(Math.floor(offset * sources.length / amount),
          Math.ceil(Math.min(offset + 6, amount) * sources.length / amount)) });
      previous.push(...set.items.map(it => options.subject === 'english' ? it.q_en || it.q_zh : it.q_zh || it.q_en));
      batches.push({ entry, set });
    }
  }
  const items = batches.flatMap(({ set, entry }) => entry.id ? set.items.map(item => ({ ...item, knowledgeId: entry.id, topic: labelOf(entry) })) : set.items);
  if (options.difficulty === 'progressive') items.sort((a, b) => a.level - b.level);
  return { ...batches[0].set, skill: entries.length === 1 ? labelOf(entries[0]) : '知识库综合练习', items, tip: null,
    intro: worksheetIntro(entries, options, items, new Map(batches.map(b => [b.entry.id, b.set.tip]))) };
};
