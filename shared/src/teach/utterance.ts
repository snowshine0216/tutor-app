// Teaching-only guard. Keep the shared hint policy independent.
import { afterWorksheetQuote } from './lines';
import { leaksFinalAnswer } from './answer-leak';
import { asNumbers, hasFalseEquation } from './math-claims';
import { countQuestions, splitSentences } from './speech-shape';
import type { NoteState, TalkLanguage, TeachItem } from './types';

export { leaksFinalAnswer } from './answer-leak';
export { hasFalseEquation } from './math-claims';
export { completeEquation as parseSpokenEquation } from './math-expression';
export { countQuestions, splitSentences } from './speech-shape';

export const mentionsLearned = (text: string): boolean => /学过|学了|教过|教了|\b(?:learned|learnt|taught)\b/i.test(text);

const englishWords = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z]{2,}/g) ?? []).filter((w) => !['there', 'are', 'is', 'the', 'how', 'many', 'what', 'and', 'for', 'you'].includes(w));

const questionNumbers = (text: string): string[] => asNumbers(text).match(/\d+/g) ?? [];

const countsAsFullZhTranslation = (text: string, item: TeachItem): boolean => {
  const normText = asNumbers(text);
  const nums = questionNumbers(item.question);
  const hitNums = nums.filter((n) => questionNumbers(normText).includes(n));
  const enRefs = englishWords(item.question).filter((w) => englishWords(text).includes(w));
  const zhLen = (text.match(/[一-鿿]/g) ?? []).length;
  const asksMeaning = /一共|总共|还剩|剩下|飞走|多了|少了|几只|几个|多少/.test(text);
  return nums.length >= 2 && hitNums.length >= nums.length && asksMeaning && zhLen >= 10 && enRefs.length === 0;
};

export const translatesWholeEnglishQuestion = (text: string, item: TeachItem): boolean =>
  item.kind === 'math_en' && countsAsFullZhTranslation(text, item);

export const mentionsEnglishKeyWord = (text: string, item: TeachItem): boolean => {
  const said = englishWords(text);
  return englishWords(item.question).some((w) => said.includes(w));
};

export const SPOKEN_LIMITS = {
  sentences: 2, length: { en: 90, zh: 90 }, questions: 1, togetherSentences: 1, noQuestions: 0,
} as const;

type SpokenCheckContext = {
  item: TeachItem;
  isLastStep: boolean;
  answerRevealed: boolean;
  noteState: NoteState | 'none';
  understandingDone: boolean;
  allowNoQuestion?: boolean;
  language?: TalkLanguage;
  worksheetOpening?: boolean;
};

const lengthProblem = (text: string, maxLength: number) =>
  text.trim().length > maxLength ? [`line too long (${text.trim().length} > ${maxLength})`] : [];

const sentenceProblem = (text: string) => {
  const count = splitSentences(text).length;
  return count > SPOKEN_LIMITS.sentences ? [`too many sentences (${count} > ${SPOKEN_LIMITS.sentences})`] : [];
};

const questionCountProblem = (text: string, allowNone: boolean) => {
  const q = countQuestions(text);
  if (allowNone && q === SPOKEN_LIMITS.noQuestions) return [];
  return q === SPOKEN_LIMITS.questions ? [] : [`expected exactly ${SPOKEN_LIMITS.questions} question, got ${q}`];
};

export const ALLOW_LAST_STEP_ANSWER = true;

const leakProblem = (text: string, ctx: SpokenCheckContext, allowLastStepAnswer: boolean) =>
  !(ctx.isLastStep && allowLastStepAnswer) && !ctx.answerRevealed && leaksFinalAnswer(text, ctx.item)
    ? ['gives away the final answer before the last step'] : [];

const learnedProblem = (text: string, ctx: SpokenCheckContext) =>
  ctx.noteState !== 'learned' && mentionsLearned(text) ? ['says 我们学过 without a learned note'] : [];

const translationProblem = (text: string, ctx: SpokenCheckContext) =>
  !ctx.understandingDone && translatesWholeEnglishQuestion(text, ctx.item)
    ? ['translates the whole English question before understanding'] : [];

export const checkSpokenLine = (text: string, ctx: SpokenCheckContext, allowLastStepAnswer: boolean = ALLOW_LAST_STEP_ANSWER): string[] => {
  const claim = ctx.worksheetOpening ? afterWorksheetQuote(text, ctx.item, ctx.language ?? 'zh') : text;
  return [
    ...sentenceProblem(text),
    ...lengthProblem(text, SPOKEN_LIMITS.length[ctx.language ?? 'zh']),
    ...questionCountProblem(text, Boolean(ctx.allowNoQuestion)),
    ...(hasFalseEquation(claim) ? ['contains a false calculation'] : []),
    ...leakProblem(claim, ctx, allowLastStepAnswer),
    ...learnedProblem(claim, ctx),
    ...translationProblem(claim, ctx),
  ];
};
