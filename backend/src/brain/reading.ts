import { readingEnd, readingIntent, readingReceipt } from './reading-followup';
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
import { ENGLISH_RULE, HELP_RULE, readPrompt, readingRules, rulesChecked } from './reading-prompt';
import type { KeyedLesson, KeyedQuestion } from './reading-parse';
import { lessonParser } from './reading-retry';
import type { ImageInput } from './types';
import { callPhoto } from './photo-call';

const line = (max: number) => z.string().trim().min(1).max(max);

export { parseLesson } from './reading-parse';
export type { KeyedLesson, KeyedQuestion } from './reading-parse';
export { publicLesson, textLesson } from './public-lesson';

// Reading and short follow-ups only need transcription and paraphrase. Grading keeps its configured effort.
const quick = (d: BrainDeps): BrainDeps => ({ ...d, effort: 'off' });

export { readPrompt } from './reading-prompt';

export const READ_ANSWER_TOKENS = 16384;

export const readLesson = async (d: BrainDeps, image: ImageInput, focus: string): Promise<KeyedLesson> => {
  const id = newId();
  // Use configured effort (e.g. low) for full-page reading so dense multi-question worksheets do not drop later questions.
  const request = { prompt: readPrompt(focus, d.figures, d.profile), images: [image], answerTokens: READ_ANSWER_TOKENS };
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

type Assessment = ReturnType<typeof assessTurn>;
type Verdict = Extract<Assessment, { kind: 'verdict' }>['verdict'];

const mathReply = (context: Conversation, current: KeyedQuestion, question: string, method: boolean) => {
  if (context.lesson.subject !== 'math') return undefined;
  if (!method) return current.meaning;
  if (!/[a-z]{2,}/i.test(current.sentence)) return undefined;
  const stage = context.turns.filter(t => (t.n ?? current.n) === current.n && asksMethod(t.question)).length;
  return mathHint(current, stage);
};

const lessonOrder = (context: Conversation, order?: readonly number[]) => {
  const valid = context.lesson.questions.map(q => q.n);
  return [...new Set([...(order ?? []).filter(id => valid.includes(id)), ...valid])];
};

const verdictReply = (subject: KeyedLesson['subject'], current: KeyedQuestion, verdict: Verdict, hasNext: boolean) => {
  if (subject === 'math') return verdict.right
    ? (hasNext ? '答对啦！要做下一题吗？' : '答对啦！这页的题都做完啦！')
    : '这次还不对，再试一次好吗？';
  if (verdict.right && !hasNext) return subject === 'english'
    ? `Great job, "${verdict.correct}" is right! You finished all the questions!` : '答对啦！这页的题都做完啦！';
  if (verdict.right && current.answerSpec?.kind === 'english-fill') {
    return `Great job, "${verdict.correct}" is right! Shall we do the next one?`;
  }
  return undefined;
};

const helpTask = (question: string, word: string | null, pronounce: string | null, english: boolean, method: boolean) => {
  if (pronounce) return `她在问英文单词 “${pronounce}” 怎么读。慢慢带她读并拆音拼读（如 ${pronounce.split('').join('-')}），不要当成释义题，也不要泄露本题答案，最后请她跟着读一遍。${HELP_RULE}`;
  if (word) {
    const language = /[\u4e00-\u9fff]/.test(question) ? '（用简单中文，例如 “before 在这里是‘在……之前’。”）' : '';
    return `她在问英文单词 “${word}” 的意思。第一句先直接结合当前题目上下文解释 “${word}” 在这里的意思${language}，不要跳过这个词，也不要泄露本题答案；再请她试着作答。${HELP_RULE}${english ? ENGLISH_RULE : ''}`;
  }
  return method ? '只给下一步的一个小提示，结合她已经尝试的步骤，问一个问题就停。不要列出完整算式、后续步骤或答案。'
    : `${HELP_RULE}${english ? ENGLISH_RULE : ''}`;
};

const modelReply = async (d: BrainDeps, context: Conversation, current: KeyedQuestion, question: string,
  loadNotes: () => Promise<string>, method: boolean, assessment: Assessment = { kind: 'none' }, hasNext = false) => {
  const { options } = current;
  const verdict = assessment.kind === 'verdict' ? assessment.verdict : null;
  const english = context.lesson.subject === 'english';
  const pronounce = extractPronounceWord(question);
  const word = pronounce ? null : extractMeaningWord(question);
  const target = pronounce ?? word;
  const source = target && options.find(s => s.toLowerCase().split(/[^a-z'-]+/).includes(target.toLowerCase()));
  const material = source ? { source, turns: context.turns } : { lesson: textLesson(context.lesson), turns: context.turns, n: current.n };
  const task = verdict
    ? `她给出了第 ${current.label ?? current.n} 题的答案，代码已经核对过：${JSON.stringify(verdict)}。对错以 right 为准，不要改判。${verdictRule(verdict, options, english, hasNext)}`
    : assessment.kind === 'confirm'
      ? `孩子的话（“${assessment.candidate}”）有犹豫、否定或听不太清。先确认她想填的答案是什么，不要直接判错或说答案，只用一句简短的话问清楚就停。`
      : helpTask(question, word, pronounce, english, method);
  const max = verdict ? 200 : 160; const ending = verdict?.right ? '最多两句短句：具体夸她，再问她要不要做下一题，以问号结尾' : '最多两句短句：先讲一个小点，再问她懂了吗或一个小问题，以问号结尾';
  const notes = shouldFetchNotes({ question, assessment, word, pronounce }) ? await loadNotes() : '';
  const prompt = `读题追问。${verdict ? rulesChecked(d.profile?.pack) : readingRules(d.profile?.pack)} ${notes}\n${task}\n${JSON.stringify({ ...material, question })}\n只返回 JSON {"reply":"${ending}，最多${max}字"}`;
  return callAndParse(quick(d), { prompt }, raw => z.object({ reply: line(max).regex(/[?？]/) }).parse(extractJson(raw)), { purpose: 'read-followup', ref: context.lesson.id });
};

export const askJudgingLesson = async (d: BrainDeps, context: Conversation, question: string, loadNotes: () => Promise<string>, n?: number,
  order?: readonly number[], assessment: Assessment = assessTurn(context, question, n)) => {
  const current = findQuestion(context.lesson, n);
  if (!current) return { reply: notesOnlyReply(context.lesson) };
  const read = optionRow(question, current.options);
  if (read) return read;
  const { subject } = context.lesson;
  const method = subject === 'math' && asksMethod(question);
  const verdict = assessment.kind === 'verdict' ? assessment.verdict : null;
  const local = mathReply(context, current, question, method);
  if (local && (method || needsHelp(question) || /读题|read it/i.test(question))) return { reply: local };
  if (assessment.kind === 'retry') return { reply: assessment.prompt };
  const hasNext = lessonOrder(context, order).at(-1) !== current.n;
  const reply = verdict ? verdictReply(subject, current, verdict, hasNext) : local;
  if (reply) return { reply };
  return modelReply(d, context, current, question, loadNotes, method, assessment, hasNext);
};

export const readingHelpTurns = (context: Conversation) => context.turns.filter(turn =>
  typeof turn.question === 'string' && readingIntent(turn.question, findQuestion(context.lesson, turn.n)?.options ?? []) === 'help');

const helpReply = (d: BrainDeps, context: Conversation, current: KeyedQuestion, question: string, loadNotes: () => Promise<string>) => {
  const method = context.lesson.subject === 'math' && asksMethod(question);
  const local = optionRow(question, current.options)?.reply ?? mathReply(context, current, question, method);
  return local ? { reply: local } : modelReply(d, { ...context, turns: readingHelpTurns(context) }, current, question, loadNotes, method);
};

export const askLesson = async (d: BrainDeps, context: Conversation, question: string, loadNotes: () => Promise<string>,
  n?: number, order?: readonly number[], auto = false): Promise<{ reply: string; nextN?: number }> => {
  const current = findQuestion(context.lesson, n);
  if (!current) return { reply: notesOnlyReply(context.lesson) };
  const { subject } = context.lesson;
  const seq = lessonOrder(context, order);
  const nextN = seq[seq.indexOf(current.n) + 1];
  const invite = auto && nextN !== undefined;
  const intent = readingIntent(question, current.options);
  const previous = context.turns.at(-1);
  const accepted = invite && previous?.n === current.n && previous.reply === readingReceipt(subject, 'answer', true)
    && /^(?:好|好的|要|行|yes|ok|okay)[。.!！\s]*$/i.test(question.trim());
  if (intent === 'next' || accepted) return nextN === undefined ? { reply: readingEnd(subject) } : { reply: '', nextN };
  if (intent === 'answer' || intent === 'check') return { reply: readingReceipt(subject, intent, invite) };
  return helpReply(d, context, current, question, loadNotes);
};
