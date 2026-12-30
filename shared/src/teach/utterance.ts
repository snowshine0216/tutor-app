// Teaching-only guard. Keep the shared hint policy independent.
import { hasChinese } from '../practice-diversity';
import { afterWorksheetQuote } from './lines';
import { hasSingleOption, leaksFinalAnswer } from './answer-leak';
import { asNumbers } from './math-claims';
import { countQuestions, splitSentences } from './speech-shape';
import { numberGroundingProblems, spokenNumbers, statementNumberProblems, stepNumberSources } from './spoken-numbers';
import { numberStatementProblems } from './number-statements';
import { givesStepAnswer } from './step-answer';
import { oneStatement } from './turn-statements';
import { scoldsChild } from './tone';
import type { NoteState, TalkLanguage, TeachItem, TeachStep } from './types';

export { leaksFinalAnswer, noteTitleGivesAnswer } from './answer-leak';
export { hasFalseEquation } from './math-claims';
export { countQuestions, splitSentences } from './speech-shape';

const recalled = /(?:学|教|讲|练|用)(?:习|解|习过)?过|学了|教了|还记得|以前|上次|你(?:已经|早就)?(?:会的|掌握了)|\b(?:remember|learned|learnt|taught|already know|did this before)\b/i;
export const mentionsLearned = (text: string): boolean => recalled.test(text);

const englishWords = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z]{2,}/g) ?? []).filter((w) => !['there', 'are', 'is', 'the', 'how', 'many', 'what', 'and', 'for', 'you'].includes(w));

const questionNumbers = (text: string): string[] => asNumbers(text).match(/\d+/g) ?? [];

const countsAsFullZhTranslation = (text: string, item: TeachItem): boolean => {
  const normText = asNumbers(text);
  const nums = questionNumbers(item.question);
  const hitNums = nums.filter((n) => questionNumbers(normText).includes(n));
  const zhLen = (text.match(/[一-鿿]/g) ?? []).length;
  const asksForTotal = /(?:一共|总共|还|现在|剩(?:下)?|总数)[^.!?。！？]{0,10}(?:几|多少)/.test(text);
  const describesChange = /飞走|拿走|走了|离开|增加|减少|吃了|用掉|得到|多了|少了|又来|又买|又有|借走|送给|送了/.test(text);
  return nums.length >= 2 && hitNums.length >= nums.length && asksForTotal && describesChange && zhLen >= 10;
};

export const translatesWholeEnglishQuestion = (text: string, item: TeachItem): boolean =>
  item.kind === 'math_en' && countsAsFullZhTranslation(text, item);

export const mentionsEnglishKeyWord = (text: string, item: TeachItem): boolean => {
  const said = englishWords(text);
  const properNames = (item.question.match(/\b[A-Z][a-z]+\b/g) ?? []).map((w) => w.toLowerCase());
  return englishWords(item.question).some((w) => said.includes(w) && !properNames.includes(w));
};

export const SPOKEN_LIMITS = {
  sentences: 2, length: { en: 90, zh: 90 }, questions: 1, togetherSentences: 1, noQuestions: 0,
} as const;

type SpokenCheckContext = {
  item: TeachItem;
  answerRevealed: boolean;
  noteState: NoteState | 'none';
  learnedTopic?: string;
  currentStep?: TeachStep;
  childText?: string;
  numberSources?: readonly string[];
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

export const learnedProblem = (text: string, state: NoteState | 'none', topic?: string): string[] => {
  if (!mentionsLearned(text)) return [];
  if (state !== 'learned') return ['says 我们学过 without a learned note'];
  return topic && text.toLowerCase().includes(topic.toLowerCase()) ? [] :
    ['claims prior learning; name the matching learned note or remove the claim'];
};

type ContentContext = Pick<SpokenCheckContext, 'item' | 'noteState' | 'learnedTopic' | 'currentStep' | 'childText' | 'numberSources'>;
export const earlyContentProblems = (text: string, ctx: ContentContext): string[] => [
  ...numberGroundingProblems(text, ctx.item, [...stepNumberSources(ctx.currentStep), ctx.childText ?? '', ...ctx.numberSources ?? []]),
  ...(hasSingleOption(text, ctx.item) ? ['names only one worksheet option; name both with 还是 / or, or remove the option'] : []),
];

export const hasDisallowedChinese = (text: string, item: TeachItem): boolean => {
  const allowed = [
    ...(item.note?.topic && hasChinese(item.note.topic) ? [item.note.topic] : []),
    ...([item.question, ...(item.options ?? [])].flatMap((s) => s.match(/[\u3400-\u9fff\uf900-\ufaff]+/g) ?? [])),
  ].sort((a, b) => b.length - a.length);
  return hasChinese(allowed.reduce((cur, word) => cur.replaceAll(word, ''), text));
};

const languageProblem = (text: string, ctx: SpokenCheckContext) =>
  ctx.language === 'en' && hasDisallowedChinese(text, ctx.item)
    ? ['uses Chinese while speaking English'] : [];

const translationProblem = (text: string, ctx: SpokenCheckContext) =>
  !ctx.understandingDone && translatesWholeEnglishQuestion(text, ctx.item)
    ? ['translates the whole English question before understanding'] : [];

const contentProblems = (text: string, ctx: SpokenCheckContext): string[] => [
  ...languageProblem(text, ctx),
  ...numberStatementProblems(text, spokenNumbers(`${ctx.item.question} ${ctx.currentStep?.question ?? ''} ${ctx.currentStep?.hint ?? ''} ${ctx.childText ?? ''}`)),
  ...(!ctx.answerRevealed && leaksFinalAnswer(text, ctx.item, ctx.childText) ? ['gives away the final answer before the last step'] : []),
  ...(scoldsChild(text) ? ['scolds the child'] : []),
  ...learnedProblem(text, ctx.noteState, ctx.learnedTopic ?? ctx.item.note?.topic),
  ...translationProblem(text, ctx),
];

export const checkSpokenLine = (text: string, ctx: SpokenCheckContext): string[] => {
  const claim = ctx.worksheetOpening ? afterWorksheetQuote(text, ctx.item, ctx.language ?? 'zh') : text;
  const leakText = ctx.worksheetOpening ? text : claim;
  return [
    ...sentenceProblem(text),
    ...lengthProblem(text, SPOKEN_LIMITS.length[ctx.language ?? 'zh']),
    ...questionCountProblem(text, Boolean(ctx.allowNoQuestion)),
    ...contentProblems(claim, ctx).filter((problem) => problem !== 'gives away the final answer before the last step'),
    ...(!ctx.answerRevealed && leaksFinalAnswer(leakText, ctx.item, ctx.childText) ? ['gives away the final answer before the last step'] : []),
    ...(!ctx.answerRevealed ? earlyContentProblems(claim, ctx) : []),
  ];
};

type StatementContext = Omit<SpokenCheckContext, 'answerRevealed'>;

export const statementProblems = (text: string, ctx: StatementContext, limit: number): string[] => [
  ...(oneStatement(text) ? [] : ['expected one statement without a question']),
  ...lengthProblem(text, limit),
  ...contentProblems(text, { ...ctx, answerRevealed: false }),
  ...(ctx.currentStep && givesStepAnswer(text, ctx.currentStep, ctx.item) ? ['gives away the step answer'] : []),
  ...(hasSingleOption(text, ctx.item) ? ['names only one worksheet option'] : []),
  ...statementNumberProblems(text, ctx.item, [...(ctx.numberSources ?? stepNumberSources(ctx.currentStep)), ctx.childText ?? '']),
];
