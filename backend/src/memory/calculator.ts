import { evalExpr, normCmp, truthOf, type Subject } from '@tutor/shared';

export type AddedKind = 'wrong' | 'right' | 'saved';
type Checkable = { subject: Subject; question: string; student: string; correct: string; right: boolean };

const compareConflict = (comparison: ReturnType<typeof truthOf>, value: Checkable, kind?: AddedKind): boolean => {
  if (kind === 'saved') return value.correct.trim() !== '' && normCmp(value.correct) !== comparison;
  return normCmp(value.correct) !== comparison || value.right !== (normCmp(value.student) === comparison);
};

const arithConflict = (truth: number, value: Checkable, kind?: AddedKind): boolean => {
  if (kind === 'saved') return value.correct.trim() !== '' && evalExpr(value.correct) !== truth;
  return evalExpr(value.correct) !== truth || value.right !== (evalExpr(value.student) === truth);
};

const BLANK_TAIL = /[=＝][(（[【]?[?？_＿□—]*[)）\]】]?[。．.?？]*$/;

export const calculatorConflict = (value: Checkable, kind?: AddedKind): boolean => {
  if (value.subject !== 'math') return false;
  const sides = value.question.split(/[○◯〇]/);
  const comparison = sides.length === 2 && truthOf({ kind: 'compare', left: sides[0], right: sides[1] });
  if (comparison) return compareConflict(comparison, value, kind);
  const truth = evalExpr(value.question.replace(/\s+/g, '').replace(BLANK_TAIL, ''));
  return truth !== null && arithConflict(truth, value, kind);
};
