import { evalExpr, normCmp, truthOf, type Cmp, type Subject } from '@tutor/shared';

export type AddedKind = 'wrong' | 'right' | 'saved';
type Checkable = { subject: Subject; question: string; student: string; correct: string; right: boolean };

// Question number: "1. " (with whitespace so decimals stay intact), "1、", "(1)", "①".
const NUMBERING = /^\s*(?:\d{1,2}[.．]\s+|\d{1,2}[、)）]\s*|[(（]\d{1,2}[)）]\s*|[①-⑳]\s*)(?=[\d０-９(（])/;
// One empty place after the last "=": marks only, never letters, digits, signs, ellipsis or a second bracket.
const EMPTY_PLACE = /[=＝](?:(?![…+＋*×÷/<>＜＞=＝(（[［【])[^\p{L}\p{N}])*(?:[(（[［【](?:(?![…+＋*×÷/<>＜＞=＝(（[［【])[^\p{L}\p{N}])*)?$/u;
const END_MARK = /[\s。．.!！?？,，;；]/;
const UNIT = /(?<=\d)\s*[(（]?\s*(?:(?![十百千万亿点]|分\s*[)）]?$)(?:(?!半)\p{Script=Han}){1,3}|[ckdm]?m|k?g)\s*[)）]?$/iu;

const trimEndMarks = (src: string): string => {
  let end = src.length;
  while (end > 0 && END_MARK.test(src[end - 1])) end -= 1;
  return end === src.length ? src : src.slice(0, end);
};

const narrowDigits = (src: string): string =>
  src.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));

const firstNumber = <T>(question: string, parse: (s: string) => T | null): T | null =>
  parse(question.replace(NUMBERING, '')) ?? parse(question);

const sumOf = (question: string): number | null =>
  firstNumber(question, (s) => evalExpr(trimEndMarks(s.replace(EMPTY_PLACE, ''))));

const cmpOf = (question: string): Cmp | null =>
  firstNumber(question, (s) => {
    const sides = trimEndMarks(s).split(/[○◯〇]/);
    return sides.length === 2 ? (truthOf({ kind: 'compare', left: sides[0], right: sides[1] }) as Cmp | null) : null;
  });

const valueOf = (answer: string): number | null =>
  evalExpr(trimEndMarks(answer).replace(UNIT, ''));

const compareConflict = (comparison: Cmp, value: Checkable, kind?: AddedKind): boolean => {
  if (kind === 'saved') return value.correct.trim() !== '' && normCmp(value.correct) !== comparison;
  return normCmp(value.correct) !== comparison || value.right !== (normCmp(value.student) === comparison);
};

const arithConflict = (truth: number, value: Checkable, kind?: AddedKind): boolean => {
  if (kind === 'saved') return value.correct.trim() !== '' && valueOf(value.correct) !== truth;
  return valueOf(value.correct) !== truth || value.right !== (valueOf(value.student) === truth);
};

export const calculatorConflict = (value: Checkable, kind?: AddedKind): boolean => {
  if (value.subject !== 'math') return false;
  const narrowed: Checkable = {
    ...value,
    question: narrowDigits(value.question),
    student: narrowDigits(value.student),
    correct: narrowDigits(value.correct),
  };
  const comparison = cmpOf(narrowed.question);
  if (comparison) return compareConflict(comparison, narrowed, kind);
  const truth = sumOf(narrowed.question);
  return truth !== null && arithConflict(truth, narrowed, kind);
};
