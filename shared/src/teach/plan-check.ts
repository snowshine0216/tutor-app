import type { NumberRule } from '../grades';
import { norm, plausible, truthOf } from '../verify';
import { pureAck } from './child-language';
import { comparisonWord } from './child-math';
import { numberReply } from './numbers';
import { questionComparison } from './math-claims';
import { sameTeachAnswer } from './child-options';
import { spokenNumbers } from './spoken-numbers';
import { checkExpressionValue, numericQuestion } from './question-math';
import { wordOperationFits } from './question-operation';
import type { StepCheck, TeachItem, TeachPlan, TeachStep } from './types';

const isBilingual = (check: Extract<StepCheck, { kind: 'accepted' }>, item: TeachItem): boolean => {
  const hasHan = (text: string) => /\p{Script=Han}/u.test(text);
  const shared = (answer: string) => numberReply(answer) !== null || sameTeachAnswer(item.correctAnswer, answer) || item.options?.some((option) => sameTeachAnswer(option, answer));
  return check.accepted.some(shared) || (check.accepted.some(hasHan) && check.accepted.some((a) => /[a-z]/i.test(a)));
};

const checkCalc = (check: Extract<StepCheck, { kind: 'calc' }>, label: string, question: string, rule?: NumberRule) => {
  const value = checkExpressionValue(check.expr);
  const asked = numericQuestion(question);
  if (asked !== null && asked !== check.expected) return [`${label}: calculation disagrees with the question`];
  if (asked === null && !wordOperationFits(question, check.expected, spokenNumbers(check.expr))) return [`${label}: calculation disagrees with the question`];
  if (value === null || !plausible(value, rule)) return [`${label}: calculation "${check.expr}" is outside the grade pack number rule`];
  return value === check.expected ? [] : [`${label}: calculation "${check.expr}" = ${value}, expected ${check.expected}`];
};

const earlierResults = (steps: readonly TeachStep[]): string[] => steps.flatMap(({ check }) =>
  check.kind === 'calc' ? [String(check.expected)] : check.accepted);

const calcFitsQuestion = (check: StepCheck | undefined, context: readonly number[], question?: string): boolean => {
  if (check?.kind !== 'calc' || question === undefined) return true;
  const heard = spokenNumbers(question);
  const asked = numericQuestion(question);
  const fitsWords = asked !== null || check.kind !== 'calc' || wordOperationFits(question, check.expected, spokenNumbers(check.expr));
  return fitsWords && (asked === null || asked === check.expected) &&
    spokenNumbers(check.expr).every((operand) => (heard.length ? heard : context).includes(operand));
};

export const calcSourceProblems = (plan: TeachPlan, item: TeachItem): string[] =>
  plan.steps.flatMap((step, i) => {
    const context = [item.question, ...earlierResults(plan.steps.slice(0, i))].flatMap(spokenNumbers);
    const fits = (check: StepCheck | undefined, ...questions: (string | undefined)[]) =>
      questions.every((question) => calcFitsQuestion(check, context, question));
    return [
      ...(fits(step.check, step.question, step.questionZh) ? [] : [`step ${i + 1} check: calculation disagrees with the spoken question`]),
      ...(fits(step.hintCheck, step.hint, step.hintZh) ? [] : [`step ${i + 1} hint check: calculation disagrees with the spoken question`]),
    ];
  });

const calculatedChoice = (answer: string, expected: string): boolean => {
  if (expected === '不够' && /^(?:不能|不行|减不了|不是|no)$/i.test(answer.trim())) return true;
  if (expected === '够' && /^(?:能|可以|行|是|yes)$/i.test(answer.trim())) return true;
  return sameTeachAnswer(answer, expected);
};

const confirmsComparison = (check: Extract<StepCheck, { kind: 'accepted' }>, question: string): boolean => {
  const numeric = numericQuestion(question);
  if (numeric !== null) return check.accepted.every((a) => numberReply(a) === numeric) &&
    !(check.wrong ?? []).some((w) => numberReply(w) === numeric);
  const expected = questionComparison(question);
  return !expected || (check.accepted.every((a) => calculatedChoice(a, expected)) &&
    !(check.wrong ?? []).some((w) => calculatedChoice(w, expected)));
};

export const hasAnswerOverlap = (check: StepCheck): boolean =>
  check.kind === 'accepted' && check.accepted.some((a) => check.wrong?.some((w) => sameTeachAnswer(a, w)));

export const checkProblems = (check: StepCheck | undefined, label: string, item: TeachItem, question: string, rule?: NumberRule): string[] => {
  if (!check) return [`${label}: missing check`];
  if (check.kind === 'calc') return checkCalc(check, label, question, rule);
  const valid = check.accepted.length && check.accepted.every((a) => a.trim() && !pureAck.test(a.trim()));
  const overlap = hasAnswerOverlap(check);
  return [
    ...(valid ? [] : [`${label}: accepted answers empty or only an acknowledgement`]),
    ...(confirmsComparison(check, question) ? [] : [`${label}: choices disagree with the calculator; list only the shortest correct choices (for example 小 or 不够)`]),
    ...(overlap ? [`${label}: accepted and wrong answers overlap`] : []),
    ...(item.kind !== 'english' || isBilingual(check, item) ? [] : [`${label}: accepted answers must cover both languages`]),
  ];
};

export const worksheetKeyAgrees = (item: TeachItem): boolean => {
  const truth = truthOf(item.check);
  if (typeof truth === 'number') return numberReply(item.correctAnswer) === truth;
  return truth === null || comparisonWord(item.correctAnswer) === truth;
};

export const matchesKey = (answer: string, item: TeachItem): boolean => {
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
