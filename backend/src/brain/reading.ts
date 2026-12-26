import { textLesson } from './public-lesson';
import type { ChosenNotes } from '../memory/notes';
import { extractMeaningWord, extractPronounceWord, type Turn } from '@tutor/shared';
import { mathHint } from './math-reading';
import { asksMethod, needsHelp, shouldFetchNotes } from './reading-intent';
import { assessReadingTurn, findQuestion, optionRow, verdictRule } from './reading-turn-rules';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { callAndParse, newId, type BrainDeps } from './call';
import { extractJson } from './parse';
import { ENGLISH_RULE, HELP_RULE, readPrompt, READING_RULES, RULES_CHECKED } from './reading-prompt';
import { InventoryMismatch, NoReadableQuestions, parseLessonReply, type KeyedLesson } from './reading-parse';
import type { ImageInput } from './types';
import { callPhoto, type ReportPhotoReply } from './photo-call';

const line = (max: number) => z.string().trim().min(1).max(max);

export { parseLesson } from './reading-parse';
export type { KeyedLesson, KeyedQuestion } from './reading-parse';
export { publicLesson, textLesson } from './public-lesson';

// Reading and short follow-ups only need transcription and paraphrase. Grading keeps its configured effort.
const quick = (d: BrainDeps): BrainDeps => ({ ...d, effort: 'off' });

export { readPrompt } from './reading-prompt';

// A retry that only found the notes never hides a question the first reply showed or named (T143).
const lessonParser = (figures: boolean) => {
  let first: { shown: boolean; named: string[] } = { shown: false, named: [] };
  return (value: unknown, report: ReportPhotoReply) => {
    try {
      const page = parseLessonReply(value, figures, report);
      if (page.questions.length || (!first.shown && !first.named.length)) return { value: page };
      if (first.shown) throw new Error('The retry lost the questions');
      return { value: { ...page, skipped: first.named } };
    } catch (error) {
      if (error instanceof NoReadableQuestions) first = { ...first, named: error.named };
      if (!(error instanceof InventoryMismatch)) throw error;
      first = { ...first, shown: true };
      return { value: error.partial, retry: 'inventory_mismatch' as const };
    }
  };
};

export const readLesson = async (d: BrainDeps, image: ImageInput, focus: string): Promise<KeyedLesson> => {
  const id = newId();
  // Use configured effort (e.g. low) for full-page reading so dense multi-question worksheets do not drop later questions.
  const request = { prompt: readPrompt(focus, d.figures), images: [image] };
  const result = await callPhoto(d, request, { purpose: 'read', ref: id }, lessonParser(Boolean(d.figures)));
  return { ...result, id, ...(d.figures ? { source: createHash('sha256').update(Buffer.from(image.base64, 'base64')).digest('hex') } : {}) };
};

export type Conversation = { lesson: KeyedLesson; turns: (Turn & { n?: number })[]; recorded?: Map<number, string>; solved?: Map<number, string>; notes?: Map<string, Promise<ChosenNotes>> };

export { findQuestion, verdictRule } from './reading-turn-rules';

const NOTES_REPLY = {
  none: { en: 'This page has only key points and no questions. Take a photo of the next page to see the questions!', zh: '这一页只有知识点，没有题目。拍下一页看看题目吧！' },
  unread: { en: 'I can see the key points, but I could not read a question. Take a closer photo of it!', zh: '知识点我看到了，还有题目没读清楚。拍近一点再拍一张吧！' },
};
export const notesOnlyReply = ({ subject, skipped }: Pick<KeyedLesson, 'subject' | 'skipped'>) =>
  NOTES_REPLY[skipped?.length ? 'unread' : 'none'][subject === 'english' ? 'en' : 'zh'];

export const assessTurn = (context: Conversation, question: string, n?: number) => {
  const current = findQuestion(context.lesson, n);
  return current ? assessReadingTurn(current, question) : { kind: 'none' as const };
};

export const askLesson = async (d: BrainDeps, context: Conversation, question: string, loadNotes: () => Promise<string>, n?: number,
  order?: readonly number[], assessment: ReturnType<typeof assessTurn> = assessTurn(context, question, n)) => {
  const current = findQuestion(context.lesson, n);
  if (!current) return { reply: notesOnlyReply(context.lesson) };
  const { options } = current;
  const read = optionRow(question, options);
  if (read) return read;
  const validNs = new Set(context.lesson.questions.map((q) => q.n));
  const picked = (order ?? []).filter((id, i, arr) => validNs.has(id) && arr.indexOf(id) === i);
  const seq = [...picked, ...context.lesson.questions.map((q) => q.n).filter((id) => !picked.includes(id))];
  const hasNext = seq.at(-1) !== current.n;
  const math = context.lesson.subject === 'math';
  const method = math && asksMethod(question);
  if (method && /[a-z]{2,}/i.test(current.sentence)) {
    const stage = context.turns.filter(t => (t.n ?? current.n) === current.n && asksMethod(t.question)).length;
    return { reply: mathHint(current, stage) };
  }
  if (math && !method && (needsHelp(question) || /读题|read it/i.test(question))) return { reply: current.meaning };

  if (assessment.kind === 'retry') return { reply: assessment.prompt };
  const verdict = assessment.kind === 'verdict' ? assessment.verdict : null; // D69: code decides, never the model
  if (math && !method && !verdict) return { reply: current.meaning };
  if (math && verdict) {
    return {
      reply: verdict.right
        ? (hasNext ? '答对啦！要做下一题吗？' : '答对啦！这页的题都做完啦！')
        : '这次还不对，再试一次好吗？',
    };
  }
  const english = context.lesson.subject === 'english';
  if (verdict?.right && hasNext && current.answerSpec?.kind === 'english-fill') {
    return { reply: `Great job, "${verdict.correct}" is right! Shall we do the next one?` };
  }
  // The server owns the terminal action; free-form provider prose cannot reopen a completed lesson.
  if (verdict?.right && !hasNext) return {
    reply: english ? `Great job, "${verdict.correct}" is right! You finished all the questions!` : '答对啦！这页的题都做完啦！',
  };
  const pronounce = extractPronounceWord(question);
  const word = pronounce ? null : extractMeaningWord(question);
  const targetWord = pronounce ?? word;
  const source = targetWord && options.find(s => s.toLowerCase().split(/[^a-z'-]+/).includes(targetWord.toLowerCase()));
  const material = source ? { source, turns: context.turns } : { lesson: textLesson(context.lesson), turns: context.turns, n: current.n };
  const askedInChinese = /[\u4e00-\u9fff]/.test(question);
  const task = verdict
    ? `她给出了第 ${current.label ?? current.n} 题的答案，代码已经核对过：${JSON.stringify(verdict)}。对错以 right 为准，不要改判。${verdictRule(verdict, options, english, hasNext)}`
    : assessment.kind === 'confirm'
      ? `孩子的话（“${assessment.candidate}”）有犹豫、否定或听不太清。先确认她想填的答案是什么，不要直接判错或说答案，只用一句简短的话问清楚就停。`
    : pronounce
      ? `她在问英文单词 “${pronounce}” 怎么读。慢慢带她读并拆音拼读（如 ${pronounce.split('').join('-')}），不要当成释义题，也不要泄露本题答案，最后请她跟着读一遍。${HELP_RULE}`
    : word
      ? `她在问英文单词 “${word}” 的意思。第一句先直接结合当前题目上下文解释 “${word}” 在这里的意思${askedInChinese ? '（用简单中文，例如 “before 在这里是‘在……之前’。”）' : ''}，不要跳过这个词，也不要泄露本题答案；再请她试着作答。${HELP_RULE}${english ? ENGLISH_RULE : ''}`
    : method ? '只给下一步的一个小提示，结合她已经尝试的步骤，问一个问题就停。不要列出完整算式、后续步骤或答案。'
    : `${HELP_RULE}${english ? ENGLISH_RULE : ''}`;
  const max = verdict ? 200 : 160;
  const endingHint = verdict?.right
    ? '最多两句短句：具体夸她，再问她要不要做下一题，以问号结尾'
    : '最多两句短句：先讲一个小点，再问她懂了吗或一个小问题，以问号结尾';
  const prompt = `读题追问。${verdict ? RULES_CHECKED : READING_RULES} ${shouldFetchNotes({ question, assessment, word, pronounce }) ? await loadNotes() : ''}
${task}
${JSON.stringify({ ...material, question })}
只返回 JSON {"reply":"${endingHint}，最多${max}字"}`;
  return callAndParse(quick(d), { prompt }, raw => z.object({ reply: line(max).regex(/[?？]/) }).parse(extractJson(raw)), { purpose: 'read-followup', ref: context.lesson.id });
};
