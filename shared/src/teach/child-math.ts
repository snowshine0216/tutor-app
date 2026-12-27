import { plausible, truthOf } from '../verify';
import { completeEquation, isInverseAddition } from './math-expression';
import { NUMBER_TOKEN, numberReply, numberWord } from './numbers';
import type { TeachItem, TeachStep } from './types';

const splitQuestion = new RegExp(`(${NUMBER_TOKEN})(?:个|只|块|颗|支|根|本|条)?(?:可以|能)?(?:分成|拆成)(${NUMBER_TOKEN})和(?:几|什么|多少)`);
const splitReply = new RegExp(`^(?:(${NUMBER_TOKEN})?(?:可以|能)?(?:分成|拆成))?(${NUMBER_TOKEN})和(${NUMBER_TOKEN})$`);

export const splitParts = (text: string) => {
  const m = text.replace(/\s/g, '').match(splitReply);
  if (!m) return null;
  const [total, first, second] = m.slice(1).map((v) => numberWord(v ?? ''));
  return { total, first, second };
};

const correctSplit = (text: string, step: TeachStep, expected: number): boolean => {
  const question = (step.questionZh ?? step.question).normalize('NFKC').replace(/\s/g, '').match(splitQuestion);
  const parts = splitParts(text);
  if (!question || !parts) return false;
  const total = numberWord(question[1]!);
  const given = numberWord(question[2]!);
  return given !== null && given === parts.first && expected === parts.second &&
    total === given + expected && (parts.total === null || parts.total === total);
};

export const comparisonWord = (text: string) => {
  if (/^(?:>|大于(?:号)?|greater than(?: sign)?)$/i.test(text)) return '>';
  if (/^(?:<|小于(?:号)?|less than(?: sign)?)$/i.test(text)) return '<';
  if (/^(?:=|等于(?:号)?|等号|equal(?:s| to)?(?: sign)?)$/i.test(text)) return '=';
  return null;
};

export const finalValue = (item: TeachItem) => truthOf(item.check) ?? (
  item.kind === 'math_zh' || item.kind === 'math_en'
    ? numberReply(item.correctAnswer) ?? comparisonWord(item.correctAnswer) : null
);

const answer = (match: 'step' | 'wrong' | 'early_final', value: number | string) =>
  ({ kind: 'answer' as const, match, value: String(value) });

export const earlyMathAnswer = (text: string, item: TeachItem) => {
  const eq = completeEquation(text);
  const value = eq ? (eq.isTrue ? eq.rhs : null) : numberReply(text.replace(/吗$/, '')) ?? comparisonWord(text);
  return value !== null && value === finalValue(item) ? answer('early_final', value) : null;
};

const equationAnswer = (text: string, step: TeachStep, item: TeachItem, expected: number) => {
  const eq = completeEquation(text);
  if (!eq || step.check.kind !== 'calc') return null;
  if (!eq.isTrue) return answer('wrong', eq.expr);
  if (eq.rhs === expected || isInverseAddition(eq, step.check.expr, expected)) return answer('step', expected);
  return earlyMathAnswer(text, item);
};

export const calcAnswer = (text: string, step: TeachStep, item: TeachItem) => {
  if (step.check.kind !== 'calc') return null;
  const { expected } = step.check;
  const candidate = text.replace(/吗$/, '');
  if (typeof expected === 'string') {
    const sign = comparisonWord(candidate);
    return sign === expected ? answer('step', sign) : earlyMathAnswer(candidate, item) ?? (sign ? answer('wrong', sign) : null);
  }
  if (correctSplit(candidate, step, expected)) return answer('step', expected);
  const value = numberReply(candidate);
  if (value === null) return equationAnswer(candidate, step, item, expected);
  if (!plausible(value)) return null;
  if (value === expected) return answer('step', value);
  return earlyMathAnswer(candidate, item) ?? answer('wrong', value);
};
