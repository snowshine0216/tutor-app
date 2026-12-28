import {
  englishTaskTypes, exampleTrue, givesAnswer, hasChinese, parseRequirementSpec, practiceDiversity, requirementIssues,
  type Tip, type Entry, type PracticeItem, type Subject,
} from '@tutor/shared';
import { FriendlyError, type BrainDeps } from './call';
import { englishSummary } from './worksheet-summary';
import { makePractice } from './practice';
import type { Mistake } from './prompts';
import type { ImageInput } from './types';
import { photosForBatch, stripSourceIds, type WorksheetPhoto } from './worksheet-photos';

export type WorksheetOptions = {
  subject: Subject; count?: number; difficulty?: 'basic' | 'medium' | 'challenge' | 'progressive'; requirements?: string;
  includeSummary?: boolean; includeHints?: boolean; includeExamples?: boolean;
  usePitfalls?: boolean; useMistakes?: boolean; useMethods?: boolean;
};
export type FrontMatter = { title: string; body: string };
type WorksheetTopic = Pick<Entry, 'topic' | 'note' | 'pitfalls'> & { id?: number };
const labelOf = (entry: WorksheetTopic) => entry.topic.split('\n')[0].slice(0, 80);
const excerpt = (text: string, items: readonly PracticeItem[], example = false, noChinese = false) => {
  const parts = [...new Set(text.split(/[。！？\n]/).map(line => line.trim()).filter(Boolean))];
  const leaks = (line: string) => items.some(item => givesAnswer(line, item.answer, `${item.q_zh} ${item.q_en}`));
  const sep = noChinese ? '. ' : '。';
  return parts
    .filter(line => (!noChinese || !hasChinese(line)) && (example ? exampleTrue(line) : !/[=＝]/.test(line)) && !leaks(line))
    .slice(0, 3).join(sep).slice(0, 180);
};

export const worksheetIntro = (entries: readonly WorksheetTopic[], options: WorksheetOptions, items: readonly PracticeItem[] = [],
  tips = new Map<number | undefined, Tip | null>()): FrontMatter[] => {
  const en = options.subject === 'english';
  const leaksAny = (line: string) => items.some((item) => givesAnswer(line, item.answer, `${item.q_zh} ${item.q_en}`));
  const cleanLabel = (k: WorksheetTopic) => {
    let raw = labelOf(k);
    if (en && hasChinese(raw)) return '';
    if (leaksAny(raw)) {
      const head = raw.split(/\s*[–—\-：:]\s*/)[0]?.trim() ?? '';
      raw = head && !leaksAny(head) ? head : '';
    }
    return raw;
  };
  const keyPoints = englishSummary(items);
  const summary = options.includeSummary ? entries.map(k => {
    const tip = tips.get(k.id)?.zh ?? '';
    const pitfalls = options.usePitfalls ? k.pitfalls : '';
    if (en) return keyPoints(k.topic, options.useMethods !== false ? k.note : '', tip, pitfalls);
    const pitfall = excerpt(pitfalls, items);
    return [cleanLabel(k), excerpt(tip, items), pitfall && '提醒：' + pitfall].filter(Boolean).join('\n');
  }).filter(Boolean) : [];
  const hints = entries.map(k => {
    const method = options.useMethods !== false && excerpt(k.note, items, false, en);
    const itemHint = items.find(it => it.knowledgeId === k.id);
    const hint = en ? itemHint?.hint_en : itemHint?.hint_zh;
    const fallback = excerpt(hint ?? '', items, false, en) || (en ? 'Read each question carefully and look for key clues.' : '先找出已知条件，再想一想解题步骤。');
    const lbl = cleanLabel(k);
    const body = method || fallback;
    return lbl ? `${lbl}${en ? ': ' : '：'}${body}` : body;
  }).filter(Boolean);
  const examples = entries.flatMap(k => {
    const source = tips.get(k.id)?.examples.join(en ? '\n' : '。') || (options.useMethods !== false ? k.note : '');
    const body = excerpt(source, items, true, en);
    const lbl = cleanLabel(k);
    return body ? [{ title: (en ? 'Example' : '示例讲解') + (lbl ? ' · ' + lbl : ''), body }] : [];
  });
  return [
    ...(options.includeSummary && summary.length ? [{ title: en ? 'Key Points' : '知识点总结', body: summary.join('\n\n') }] : []),
    ...(options.includeHints && hints.length ? [{ title: en ? 'Study Tips' : '解题方法提示', body: hints.join('\n\n') }] : []),
    ...(options.includeExamples ? examples : []),
  ];
};

const batchPlanFor = (
  options: WorksheetOptions,
  batchSize: number,
  coveredTypes: ReadonlySet<string>,
  openEndedSoFar: number,
): string | undefined => {
  const spec = parseRequirementSpec(options.requirements);
  if (options.subject !== 'english' && !spec.requestedTypes.length && !spec.optionsMode) return undefined;
  const parts: string[] = [];
  if (spec.requestedTypes.length) {
    const remaining = spec.requestedTypes.filter((t) => !coveredTypes.has(t));
    const target = (remaining.length ? remaining : spec.requestedTypes).slice(0, batchSize);
    parts.push(`Cover task types in this batch: ${target.join(', ')}.`);
  } else if (options.subject === 'english') {
    const defaults = ['fill-blank', 'dialogue', 'reading', 'spelling'];
    const remaining = defaults.filter((t) => !coveredTypes.has(t));
    const target = (remaining.length ? remaining : defaults).slice(0, batchSize);
    parts.push(`Use varied English task types such as: ${target.join(', ')}.`);
  }
  if (coveredTypes.size > 0) parts.push(`Earlier batches already used: ${[...coveredTypes].join(', ')}.`);
  if (spec.optionsMode === 'none') {
    parts.push(`All ${batchSize} questions must have NO options ("choices": []).`);
  } else if (spec.optionsMode === 'mixed' || (options.subject === 'english' && spec.optionsMode !== 'choices')) {
    const needOpen = openEndedSoFar === 0 ? Math.max(1, Math.ceil(batchSize / 2)) : Math.max(1, Math.floor(batchSize / 2));
    parts.push(`Include at least ${needOpen} open-ended question(s) with NO options ("choices": []).`);
  }
  return parts.join(' ');
};

const worksheetTitle = (entries: readonly WorksheetTopic[], subject: Subject): string => {
  if (entries.length !== 1) return subject === 'english' ? 'English Practice Worksheet' : '知识库综合练习';
  const lbl = labelOf(entries[0]);
  return subject === 'english' && hasChinese(lbl) ? 'English Practice Worksheet' : lbl;
};

export const makeWorksheet = async (deps: BrainDeps, entries: readonly WorksheetTopic[], options: WorksheetOptions,
  mistakes: readonly (Mistake & { id?: string; knowledgeId?: number })[], photoPool: readonly WorksheetPhoto[] = []) => {
  const count = options.count ?? 6;
  if (!entries.length || !Number.isInteger(count) || count < 1) throw new FriendlyError('no_items', 'Select a topic and a positive whole question count');
  const batches: Array<{ entry: WorksheetTopic; set: Awaited<ReturnType<typeof makePractice>>; req: Parameters<typeof makePractice>[1]; images: readonly ImageInput[] }> = [];
  const previous: string[] = [];
  const coveredTypes = new Set<string>();
  let openEndedCount = 0;

  for (const [index, entry] of entries.entries()) {
    const amount = Math.floor(count / entries.length) + Number(index < count % entries.length);
    const sources = mistakes.filter(m => m.knowledgeId === entry.id);
    const focus = ['[Knowledge worksheet]', entry.topic, options.useMethods !== false ? entry.note : '', options.usePitfalls ? `易错点：${entry.pitfalls}` : ''].filter(Boolean).join('\n');
    for (let offset = 0; offset < amount; offset += 6) {
      const batchSize = Math.min(6, amount - offset);
      const batchPlan = batchPlanFor(options, batchSize, coveredTypes, openEndedCount);
      const rawSources = entry.id ? (options.useMistakes ? sources : undefined) : sources.slice(Math.floor(offset * sources.length / amount),
        Math.ceil(Math.min(offset + 6, amount) * sources.length / amount));
      const batchImages = rawSources && photoPool.length ? photosForBatch(rawSources, photoPool) : [];
      const req: Parameters<typeof makePractice>[1] = {
        subject: options.subject,
        skill: labelOf(entry),
        focus: `${focus}\n[Worksheet batch ${previous.length}]`,
        avoidQuestions: [...previous],
        count: batchSize,
        difficulty: options.difficulty,
        requirements: options.requirements,
        batchPlan,
        mistakes: rawSources ? stripSourceIds(rawSources) : undefined,
      };
      const set = await makePractice(deps, req, batchImages.length ? batchImages : undefined);
      previous.push(...set.items.map(it => options.subject === 'english' ? it.q_en || it.q_zh : it.q_zh || it.q_en));
      if (options.subject === 'english') {
        set.items.flatMap(englishTaskTypes).forEach((t) => coveredTypes.add(t));
      }
      openEndedCount += set.items.filter((it) => it.choices.length === 0).length;
      batches.push({ entry, set, req, images: batchImages });
    }
  }

  const assemble = () => batches.flatMap(({ set, entry }) =>
    entry.id ? set.items.map(item => ({ ...item, knowledgeId: entry.id, topic: labelOf(entry) })) : set.items);

  let items = assemble();
  const skill = worksheetTitle(entries, options.subject);

  const wholeIssues = () => [
    ...(items.length === count ? [] : [`需要 ${count} 道可用题目，这次只有 ${items.length} 道`]),
    ...requirementIssues(items, options.requirements, options.subject, { batch: false }),
    ...(options.subject === 'english' ? practiceDiversity(items, skill, 'english', options.requirements) : []),
  ];
  const issues = wholeIssues();
  if (issues.length) {
    const last = batches[batches.length - 1];
    const repaired = await makePractice(deps, {
      ...last.req,
      batchPlan: `${last.req.batchPlan ?? ''} Full-worksheet repair — fix these missing requirements across the worksheet: ${issues.join('; ')}.`.trim(),
    }, last.images.length ? last.images : undefined);
    batches[batches.length - 1] = { ...last, set: repaired };
    items = assemble();
  }
  const remaining = wholeIssues();
  if (remaining.length) throw new FriendlyError('no_items', remaining.join('。'));

  if (options.difficulty === 'progressive') items.sort((a, b) => a.level - b.level);
  return {
    ...batches[0].set,
    skill,
    items,
    tip: null,
    intro: worksheetIntro(entries, options, items, new Map(batches.map(b => [b.entry.id, b.set.tip]))),
  };
};
