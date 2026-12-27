import type { NumberRule } from '../grades';
import { evalExpr, plausible } from '../verify';
import { pureAck } from './child-language';
import { sameTeachAnswer } from './child-options';
import type { StepCheck, TeachItem } from './types';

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

export const checkProblems = (check: StepCheck | undefined, label: string, item: TeachItem, rule?: NumberRule): string[] => {
  if (!check) return [`${label}: missing check`];
  if (check.kind === 'calc') return checkCalc(check, label, rule);
  const valid = check.accepted.length && check.accepted.every((a) => a.trim() && !pureAck.test(a.trim()));
  const overlap = check.accepted.some((a) => check.wrong?.some((w) => sameTeachAnswer(a, w)));
  return [
    ...(valid ? [] : [`${label}: accepted answers empty or only an acknowledgement`]),
    ...(overlap ? [`${label}: accepted and wrong answers overlap`] : []),
    ...(item.kind !== 'english' || isBilingual(check, item) ? [] : [`${label}: accepted answers must cover both languages`]),
  ];
};
