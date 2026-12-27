import { answerForms } from './child-options';
import { leaksFinalAnswer, mentionsWorksheetKey } from './answer-leak';
import type { TeachItem, TeachStep } from './types';

export const givesStepAnswer = (text: string, step: TeachStep, item: TeachItem): boolean => {
  const keys = step.check.kind === 'calc' ? [String(step.check.expected)] : step.check.accepted.flatMap(answerForms);
  const { check: _, ...sheet } = item;
  const worksheet = step.check.kind === 'calc' ? { ...sheet, check: { kind: 'arith' as const, expr: step.check.expr } } : sheet;
  return keys.some((correctAnswer) => {
    const checkItem = { ...worksheet, correctAnswer, acceptedAnswers: [] };
    return leaksFinalAnswer(text, checkItem) || (step.check.kind === 'calc' && mentionsWorksheetKey(text, checkItem));
  });
};
