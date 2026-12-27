import { answerForms } from './child-options';
import { leaksFinalAnswer, mentionsWorksheetKey } from './answer-leak';
import { stepHint, stepQuestion } from './lines';
import { beforeQuestion, statementRoom } from './turn-statements';
import { statementProblems } from './utterance';
import type { TeachItem, TeachPlan, TeachStep } from './types';

const clueFields = (item: TeachItem) => item.kind === 'english' ? ['clue', 'clueZh'] as const : ['clue'] as const;
type ClueField = ReturnType<typeof clueFields>[number];

const givesStepAnswer = (text: string, step: TeachStep, item: TeachItem): boolean => {
  const keys = step.check.kind === 'calc' ? [String(step.check.expected)] : step.check.accepted.flatMap(answerForms);
  const { check: _, ...worksheet } = item;
  return keys.some((correctAnswer) => {
    const checkItem = { ...worksheet, correctAnswer, acceptedAnswers: [] };
    return leaksFinalAnswer(text, checkItem) || (step.check.kind === 'calc' && mentionsWorksheetKey(text, checkItem));
  });
};

const checkClue = (plan: TeachPlan, step: TeachStep, item: TeachItem, i: number, field: ClueField): string[] => {
  const text = step[field];
  if (!text) return ['missing clue'];
  const language = item.kind === 'english' && field === 'clue' ? 'en' : 'zh';
  const questions = [stepHint(step, language), stepQuestion(step, language)];
  const limit = Math.min(...questions.map((q) => statementRoom(q, language, 45)));
  return [
    ...statementProblems(text, { item, currentStep: step, language, understandingDone: i > 0,
      noteState: plan.noteFits && item.note?.id === plan.noteId ? item.note.state : 'none' }, limit),
    ...(questions.some((q) => beforeQuestion(text, q, language).length > 90) ? ['does not fit before the question'] : []),
    ...(givesStepAnswer(text, step, item) ? ['gives away the step answer'] : []),
  ];
};

export const checkClues = (plan: TeachPlan, item: TeachItem) => {
  const checked = plan.steps.map((step, i) => {
    const fields = clueFields(item).map((field) => ({ field, problems: checkClue(plan, step, item, i, field) }));
    const problems = fields.flatMap(({ field, problems }) => problems.map((problem) => `step ${i + 1} ${field}: ${problem}`));
    const safe = (field: ClueField) => fields.some((entry) => entry.field === field && !entry.problems.length) ? step[field] : undefined;
    return { step: { ...step, clue: safe('clue'), clueZh: safe('clueZh') }, problems };
  });
  return { plan: { ...plan, steps: checked.map(({ step }) => step) }, problems: checked.flatMap(({ problems }) => problems) };
};
