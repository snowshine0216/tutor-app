// Practice questions, levels 1–6, from a skill or a mistake (prototype pracPrompt + fixItem).
import {
  hasChinese, practiceDiversity, requirementIssues, type PracticeItem, type Subject, type Tip,
} from '@tutor/shared';
import { callAndParse, FriendlyError, newId, type BrainDeps } from './call';
import { practicePrompt, type PracticeSource } from './prompts';
import { parsePractice } from './parse';
import type { ImageInput } from './types';
import { withPhotoPrompt } from './worksheet-photos';

export type PracticeSet = { setId: string; subject: Subject; skill: string; items: PracticeItem[]; tip: Tip | null; model: string };

const difficultyIssues = (items: readonly PracticeItem[], src: PracticeSource): string[] => {
  if (!src.difficulty || src.difficulty === 'progressive') return [];
  const levels = { basic: [1, 2], medium: [3, 4], challenge: [5, 6] }[src.difficulty];
  return items.every(it => levels.includes(it.level)) ? [] : [`每道题的难度必须是 ${levels.join(' 或 ')}`];
};

const sanitizeItem = (it: PracticeItem, subject: Subject): PracticeItem =>
  (subject === 'english' ? { ...it, q_zh: '', ...(it.hint_zh ? { hint_zh: '' } : {}) } : it);

const sanitizeTip = (tip: Tip | null, subject: Subject): Tip | null => {
  if (!tip || subject !== 'english') return tip;
  const zh = hasChinese(tip.zh) ? '' : tip.zh;
  const examples = tip.examples.filter((e) => !hasChinese(e));
  const mistake = hasChinese(tip.mistake) ? '' : tip.mistake;
  return zh ? { zh, examples, mistake } : null;
};

const missingEnglishIssues = (items: readonly PracticeItem[], subject: Subject): string[] =>
  (subject === 'english'
    ? items.flatMap((it, k) => (it.q_en.trim() ? [] : [`q${k + 1} is missing English question text (q_en)`]))
    : []);

const worksheetIssues = (items: readonly PracticeItem[], src: PracticeSource): string[] => [
  ...difficultyIssues(items, src),
  ...(items.length < (src.count ?? 6) ? [`需要 ${src.count ?? 6} 道可用题目，这次只有 ${items.length} 道`] : []),
  ...(items.some(it => src.avoidQuestions?.includes(src.subject === 'english' ? it.q_en || it.q_zh : it.q_zh || it.q_en)) ? ['不要重复本卷已有的题目'] : []),
  ...missingEnglishIssues(items, src.subject),
  ...requirementIssues(items, src.requirements, src.subject, { batch: Boolean(src.batchPlan) }),
  ...Array.from({ length: Math.ceil(items.length / 6) }, (_, i) =>
    practiceDiversity(items.slice(i * 6, i * 6 + 6), src.skill, src.subject, src.requirements)).flat(),
];

export const makePractice = async (d: BrainDeps, src: PracticeSource, images?: readonly ImageInput[]): Promise<PracticeSet> => {
  const setId = newId();
  const hasPhotos = Boolean(images?.length);
  const prompt = withPhotoPrompt(practicePrompt(src), hasPhotos);
  const meta = { purpose: 'practice', ref: setId };
  const parse = (raw: string) => {
    const parsed = parsePractice(raw, src.count ?? 6);
    return {
      items: parsed.items.map((it) => sanitizeItem(it, src.subject)),
      tip: sanitizeTip(parsed.tip, src.subject),
    };
  };
  const requestFor = (text: string) => (hasPhotos ? { prompt: text, images } : { prompt: text });
  let result = await callAndParse(d, requestFor(prompt), parse, meta);
  const issues = worksheetIssues(result.items, src);
  if (issues.length) {
    result = await callAndParse(
      d,
      requestFor(`${prompt}\nThe previous set failed worksheet quality/requirements: ${issues.join('; ')}. Replace it with a new varied set that fixes EVERY issue above. Follow ALL parent requirements strictly.`),
      parse,
      meta,
    );
  }
  const { items, tip } = result;
  const repeated = worksheetIssues(items, src);
  if (repeated.length) throw new FriendlyError('no_items', repeated.join('。'));
  return { setId, subject: src.subject, skill: src.skill, items, tip, model: d.provider.model };
};
