import { completeEquation } from './math-expression';
import { splitSentences } from './speech-shape';
import { CLASSIFIER, NUMBER_TOKEN, numberWord } from './numbers';
import { placeValueGroundedDigits, placeValueSubject } from './place-value';
import type { TeachItem, TeachStep } from './types';

const formal = '零壹贰叁肆伍陆柒捌玖拾佰';
const common = '零一二三四五六七八九十百';
export const normalizeNumberNames = (text: string) => text.normalize('NFKC')
  .replace(/[壹贰叁肆伍陆柒捌玖拾佰]/g, (digit) => common[formal.indexOf(digit)]!);

const quantityEnd = /^$|^\s|^[，,。；;：:！!？?、"'”’」)）\]]/;
const quantityFollower = new RegExp(`^(?:${CLASSIFIER}|[十百画声加减乘除和与跟比是有等得]|个[十一])`);
const nonQuantityTail = /^[样起会点下边半旁]|^位数/;

const isChineseQuantity = (raw: string, before: string, after: string, question?: string): boolean => {
  if (raw === '一' && Boolean(before.at(-1)) && before.at(-1) === after[0] && /\p{Script=Han}/u.test(after[0]!)) return false;
  if (raw === '一' && /[那这哪]\s*$/.test(before) && /^位/.test(after)) return false;
  if (raw === '十' && /^分(?!钟|钱|数|\s|$|[，,。；;：:！!？?])/.test(after)) return false;
  if (raw !== '一' && raw !== '两') return true;
  if (/这\s*$/.test(before) && /^个[词字数]/.test(after)) return false;
  if (raw === '一' && (/^(\p{Script=Han})一\1/u.test(after) || /一(\p{Script=Han})$/u.exec(before)?.[1] === after[0])) return false;
  if (nonQuantityTail.test(after)) return false;
  if (quantityEnd.test(after) || quantityFollower.test(after)) return true;
  const noun = after.match(/^([\p{Script=Han}]{1,2})/u)?.[1];
  return Boolean(question && noun && question.includes(noun));
};

export const numberOccurrences = (text: string, question?: string) => {
  const line = normalizeNumberNames(text);
  return [...line.matchAll(new RegExp(NUMBER_TOKEN.replace('-?\\d+', '\\d+'), 'gi'))].flatMap((match) => {
    const before = line.slice(0, match.index), after = line.slice(match.index + match[0].length);
    const value = numberWord(match[0]);
    const ordinal = /第\s*$/.test(before) && /^\s*[步句题个声]/.test(after);
    const idiom = value === 1 && /^(?:\s+)?(?:way|of them)\b/.test(after);
    const method = value === 10 && (/[凑破]$/.test(before) && /^(?:法|$)/.test(after) || /^位/.test(after));
    const pronoun = /^one$/i.test(match[0]) && /\b(?:which|this|that|the)\s*$/i.test(before);
    const chineseOk = !/^[一两十]$/.test(match[0]) || isChineseQuantity(match[0], before, after, question);
    return value === null || ordinal || idiom || method || pronoun || !chineseOk ? [] : [{ value, raw: match[0], before, after }];
  });
};

export const spokenNumbers = (text: string): number[] => spokenNumbersIn(text);

const spokenNumbersIn = (text: string, question?: string): number[] => [
  ...numberOccurrences(text, question).map(({ value }) => value),
  ...(text.match(/●+/g) ?? []).map((dots) => dots.length),
];

export const stepNumberSources = (step: TeachStep | undefined): string[] =>
  step ? [step.question, step.questionZh ?? '', step.hint, step.hintZh ?? ''] : [];

const groundedPlaceDigits = (line: string, allowed: ReadonlySet<number>): number[] => {
  const clauses = normalizeNumberNames(line).split(/[.。!！?？,，;；]+/);
  return clauses.reduce<{ subject?: number; digits: number[] }>((acc, clause) => {
    const subject = placeValueSubject(clause) ?? acc.subject;
    return { subject, digits: [...acc.digits, ...placeValueGroundedDigits(clause, allowed, acc.subject)] };
  }, { digits: [] }).digits;
};

export const numberGroundingProblems = (line: string, item: TeachItem, sources: readonly string[]): string[] => {
  const allowed = new Set([item.question, ...sources].flatMap((s) => spokenNumbersIn(s, item.question)));
  for (const digit of groundedPlaceDigits(line, allowed)) allowed.add(digit);
  const foreign = [...new Set(spokenNumbersIn(line, item.question).filter((value) => !allowed.has(value)))];
  return foreign.length ? [`uses new numbers (${foreign.join(', ')}); use only numbers in the question, current step or hint, or her last reply`] : [];
};

const binaryResult = /^\s*(-?\d+(?:\.\d+)?)\s*([+*/-])\s*(-?\d+(?:\.\d+)?)\s*=\s*(-?\d+(?:\.\d+)?)\s*$/;

export const statementNumberProblems = (line: string, item: TeachItem, sources: readonly string[]): string[] => {
  const context = new Set([item.question, ...sources].flatMap((text) => spokenNumbersIn(text, item.question)));
  const computed = splitSentences(normalizeNumberNames(line)).flatMap((sentence) => sentence.split(/[,，;；]/)).flatMap((clause) => {
    const equation = completeEquation(clause);
    const operands = equation?.expr.match(binaryResult);
    return equation?.isTrue && operands && context.has(Number(operands[1])) && context.has(Number(operands[3])) ? [equation.rhs] : [];
  });
  const opaque = /[千万亿兆廿卅仟]|(?:半个|一半|负数|负\s*[\d零一二三四五六七八九十]|零下)|\b(?:hundreds|thousands?|millions?|billions?|dozen|half|quarter|double|twice|triple)\b/i;
  const signed = [...line.normalize('NFKC').matchAll(/(?:^|[^\d\s百十零一二两三四五六七八九])\s*[-−](\d+(?:\.\d+)?)/g)]
    .map((m) => -Number(m[1]));
  const foreign = [...spokenNumbersIn(line, item.question), ...signed].some((value) => !context.has(value) && !computed.includes(value));
  return foreign || opaque.test(line) ? ['uses an ungrounded number'] : [];
};
