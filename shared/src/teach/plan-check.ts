import type { NumberRule } from '../grades';
import { evalExpr, norm, plausible, truthOf } from '../verify';
import { pureAck } from './child-language';
import { comparisonWord } from './child-math';
import { numberReply } from './numbers';
import { questionComparison } from './math-claims';
import { sameTeachAnswer } from './child-options';
import type { StepCheck, TeachItem, TeachStep } from './types';

const isBilingual = (check: Extract<StepCheck, { kind: 'accepted' }>, item: TeachItem): boolean => {
  const hasHan = (text: string) => /\p{Script=Han}/u.test(text);
  const shared = (answer: string) => /^\d+$/.test(answer) || item.options?.some((option) => sameTeachAnswer(option, answer));
  return check.accepted.some(shared) || (check.accepted.some(hasHan) && check.accepted.some((a) => /[a-z]/i.test(a)));
};

const checkCalc = (check: Extract<StepCheck, { kind: 'calc' }>, label: string, rule?: NumberRule) => {
  const value = evalExpr(check.expr);
  if (value === null || !plausible(value, rule)) return [`${label}: calculation "${check.expr}" is outside the grade pack number rule`];
  return value === check.expected ? [] : [`${label}: calculation "${check.expr}" = ${value}, expected ${check.expected}`];
};

const calculatedChoice = (answer: string, expected: string): boolean => {
  if (expected === '不够' && /^(?:不能|不行|减不了|不是|no)$/i.test(answer.trim())) return true;
  if (expected === '够' && /^(?:能|可以|行|是|yes)$/i.test(answer.trim())) return true;
  return sameTeachAnswer(answer, expected);
};

const confirmsComparison = (check: Extract<StepCheck, { kind: 'accepted' }>, question: string): boolean => {
  const expected = questionComparison(question);
  return !expected || (check.accepted.every((a) => calculatedChoice(a, expected)) &&
    !(check.wrong ?? []).some((w) => calculatedChoice(w, expected)));
};

export const checkProblems = (check: StepCheck | undefined, label: string, item: TeachItem, question: string, rule?: NumberRule): string[] => {
  if (!check) return [`${label}: missing check`];
  if (check.kind === 'calc') return checkCalc(check, label, rule);
  const valid = check.accepted.length && check.accepted.every((a) => a.trim() && !pureAck.test(a.trim()));
  const overlap = check.accepted.some((a) => check.wrong?.some((w) => sameTeachAnswer(a, w)));
  return [
    ...(valid ? [] : [`${label}: accepted answers empty or only an acknowledgement`]),
    ...(confirmsComparison(check, question) ? [] : [`${label}: choices disagree with the calculator`]),
    ...(overlap ? [`${label}: accepted and wrong answers overlap`] : []),
    ...(item.kind !== 'english' || isBilingual(check, item) ? [] : [`${label}: accepted answers must cover both languages`]),
  ];
};

const matchesKey = (answer: string, item: TeachItem): boolean => {
  const truth = truthOf(item.check);
  if (typeof truth === 'number') return numberReply(answer) === truth;
  if (truth !== null) return comparisonWord(answer) === truth;
  const sheetKey = sameTeachAnswer(answer, item.correctAnswer);
  const competing = (item.options ?? []).some((o) => norm(o) !== norm(item.correctAnswer) && sameTeachAnswer(answer, o));
  return !competing && (sheetKey || (item.acceptedAnswers ?? []).some((a) => sameTeachAnswer(answer, a)));
};

export const finalCheckMatches = (step: TeachStep, item: TeachItem): boolean => {
  const check = step.check;
  if (check.kind === 'calc') return matchesKey(String(check.expected), item);
  return check.accepted.length > 0 && check.accepted.every((a) => matchesKey(a, item) && !sameTeachAnswer(a, item.studentAnswer));
};
