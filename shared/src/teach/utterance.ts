// Pure checks on plan and spoken utterances (reuses verify.ts calculator and hint.ts leak check).
import { givesAnswer } from '../hint';
import { chineseToNum } from '../numerals';
import { equationTrue, evalExpr, toNum, truthOf } from '../verify';
import type { NoteState, TalkLanguage, TeachItem } from './types';

const ZH_NUM = /[零〇一二两三四五六七八九十百]+/g;
const MATH_NUMBER = String.raw`-?\d+(?:\.\d+)?`;
const MATH_SIDE = String.raw`${MATH_NUMBER}(?:\s*[+*/-]\s*${MATH_NUMBER})*`;
const EQ_RE = new RegExp(String.raw`${MATH_SIDE}(?:\s*=\s*${MATH_SIDE})+`, 'g');
const EXPR_RE = /\d+(?:\.\d+)?(?:\s*[+\-−×÷*/]\s*\d+(?:\.\d+)?)+/g;

const normalizeSpokenMath = (text: string): string =>
  text.normalize('NFKC')
    .replace(/＝/g, '=')
    .replace(/−|－/g, '-')
    .replace(/＋/g, '+')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/减去?/g, '-')
    .replace(/加上?/g, '+')
    .replace(/乘以?/g, '*')
    .replace(/除以?/g, '/')
    .replace(/等于/g, '=')
    .replace(ZH_NUM, (w, at: number, src: string) => {
      const after = src.slice(at + w.length);
      if (w.length === 1 && /^[起样边共些般定直下看想试遍比数个只本根条颗块]/.test(after) && !/[+\-*/=]/.test(src.slice(Math.max(0, at - 2), at))) {
        return w;
      }
      return String(chineseToNum(w));
    });

const normalizeEqShi = (normed: string): string =>
  normed.replace(/(\d+(?:\.\d+)?(?:\s*[+\-*/]\s*\d+(?:\.\d+)?)+)\s*(?:是|得)\s*(-?\d+(?:\.\d+)?)/g, '$1=$2');

const spokenEquations = (text: string): string[] => normalizeEqShi(normalizeSpokenMath(text)).match(EQ_RE) ?? [];

const hasFalseLink = (equation: string): boolean => {
  const sides = equation.split('=');
  return sides.slice(1).some((side, i) => equationTrue(`${sides[i]}=${side}`) === false);
};

export const parseSpokenEquation = (text: string): { expr: string; rhs: number; isTrue: boolean } | null => {
  const matches = spokenEquations(text);
  if (matches.length !== 1) return null;
  const eq = matches[0]!;
  const rhs = evalExpr(eq.split('=').at(-1));
  return rhs === null ? null : { expr: eq, rhs, isTrue: !hasFalseLink(eq) };
};

const cleanMath = (s: string) => s.replace(/\s+/g, '');

// Quoting an English question is different from asking it. Retain the original punctuation in returned sentences.
const englishQuotePunctuation = (text: string): string =>
  text.replace(/“[^”]+”|‘[^’]+’|"[^"]+"|(?<![a-z])'[^']+'(?![a-z])/gi, (quote) =>
    /[a-z]/i.test(quote) && !/\p{Script=Han}/u.test(quote)
      ? quote.replace(/[?？]/g, (mark) => mark === '?' ? '\u0001' : '\u0002')
      : quote);

export const splitSentences = (text: string): string[] =>
  englishQuotePunctuation(text.trim())
    .replace(/(\d)\.(\d)/g, '$1\u0000$2')
    .split(/[.。！？!?]+/)
    .map((s) => s.replace(/\u0000/g, '.').replace(/\u0001/g, '?').replace(/\u0002/g, '？').trim())
    .filter(Boolean);

export const countQuestions = (text: string): number => (englishQuotePunctuation(text).match(/[?？]/g) ?? []).length;

export const hasFalseEquation = (text: string): boolean => spokenEquations(text).some(hasFalseLink);

const questionExprs = (question: string): Set<string> => {
  const norm = normalizeSpokenMath(question);
  return new Set((norm.match(EXPR_RE) ?? []).map(cleanMath));
};

const targetNumber = (item: TeachItem): number | null => {
  const truth = truthOf(item.check);
  return typeof truth === 'number' ? truth : toNum(item.correctAnswer);
};

const leaksBySum = (text: string, item: TeachItem): boolean => {
  const target = targetNumber(item);
  if (target === null) return false;
  const known = questionExprs(item.question);
  const norm = normalizeSpokenMath(text);
  const exprs = norm.match(EXPR_RE) ?? [];
  return exprs.some((raw) => !known.has(cleanMath(raw)) && evalExpr(raw) === target);
};

export const leaksFinalAnswer = (text: string, item: TeachItem): boolean => {
  if (!text.trim() || !item.correctAnswer.trim()) return false;
  return givesAnswer(text, item.correctAnswer, item.question) || leaksBySum(text, item);
};

export const mentionsLearned = (text: string): boolean => /我们(?:用)?学过/.test(text);

const englishWords = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z]{2,}/g) ?? []).filter((w) => !['there', 'are', 'is', 'the', 'how', 'many', 'what', 'and', 'for', 'you'].includes(w));

const questionNumbers = (text: string): string[] => text.match(/\d+/g) ?? [];

const countsAsFullZhTranslation = (text: string, item: TeachItem): boolean => {
  const normText = text.replace(ZH_NUM, (w) => String(chineseToNum(w)));
  const nums = questionNumbers(item.question);
  const hitNums = nums.filter((n) => normText.includes(n));
  const enRefs = englishWords(item.question).filter((w) => text.toLowerCase().includes(w));
  const zhLen = (text.match(/[一-鿿]/g) ?? []).length;
  const asksMeaning = /一共|总共|还剩|剩下|飞走|多了|少了|几只|几个|多少/.test(text);
  return nums.length >= 2 && hitNums.length >= nums.length && asksMeaning && zhLen >= 10 && enRefs.length === 0;
};

export const translatesWholeEnglishQuestion = (text: string, item: TeachItem): boolean =>
  item.kind === 'math_en' && countsAsFullZhTranslation(text, item);

export const mentionsEnglishKeyWord = (text: string, item: TeachItem): boolean => {
  const lower = text.toLowerCase();
  return englishWords(item.question).some((w) => lower.includes(w));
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

const leakProblem = (text: string, ctx: SpokenCheckContext) =>
  !ctx.isLastStep && !ctx.answerRevealed && leaksFinalAnswer(text, ctx.item)
    ? ['gives away the final answer before the last step'] : [];

const learnedProblem = (text: string, ctx: SpokenCheckContext) =>
  ctx.noteState !== 'learned' && mentionsLearned(text) ? ['says 我们学过 without a learned note'] : [];

const translationProblem = (text: string, ctx: SpokenCheckContext) =>
  !ctx.understandingDone && translatesWholeEnglishQuestion(text, ctx.item)
    ? ['translates the whole English question before understanding'] : [];

export const checkSpokenLine = (text: string, ctx: SpokenCheckContext): string[] => [
  ...sentenceProblem(text),
  ...lengthProblem(text, SPOKEN_LIMITS.length[ctx.language ?? 'zh']),
  ...questionCountProblem(text, Boolean(ctx.allowNoQuestion)),
  ...(hasFalseEquation(text) ? ['contains a false calculation'] : []),
  ...leakProblem(text, ctx),
  ...learnedProblem(text, ctx),
  ...translationProblem(text, ctx),
];
