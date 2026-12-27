// Checks on one field of a teaching step, shared by the plan checker and the repair pass.
import { assertsOnePrintedOption, statesOnlyWorksheetKey } from './final-answer';
import { hasChinese } from '../practice-diversity';
import { numberStatementProblems } from './number-statements';
import { spokenNumbers } from './spoken-numbers';
import { countQuestions, splitSentences } from './speech-shape';
import type { TeachItem, TeachStep } from './types';
import { earlyContentProblems, leaksFinalAnswer, SPOKEN_LIMITS } from './utterance';

const calcSources = (step: TeachStep): readonly string[] => [step.check, step.hintCheck].flatMap((check) =>
  check?.kind === 'calc' ? [check.expr, String(check.expected)] : []);

// The demonstration shows this step's own result, so its accepted answers count as known numbers.
export const stepSources = (step: TeachStep, label = ''): readonly string[] =>
  [...calcSources(step), ...(label.startsWith('together') && step.check.kind === 'accepted' ? step.check.accepted : [])];

const inEnglishOnly = (text: string, item: TeachItem) => item.kind !== 'english' && /[a-z]{2,}/i.test(text) && !hasChinese(text);

export const fieldProblems = (label: string, text: string, step: TeachStep, item: TeachItem, last: boolean): string[] => {
  const ctx = { item, currentStep: step, numberSources: stepSources(step, label), noteState: 'none' as const };
  const early = !last || !label.startsWith('together');
  return [
    ...(early && leaksFinalAnswer(text, item) ? ['leaks the final answer; use a clue or ask for the result instead'] : []),
    ...(early ? earlyContentProblems(text, ctx) : []),
    ...(last && /^(?:hint|question)/.test(label) && assertsOnePrintedOption(text, item) ? ['asserts only one worksheet option'] : []),
    ...(!early && !statesOnlyWorksheetKey(text, item, step.check.kind === 'accepted' ? step.check.wrong : undefined)
      ? ['must state just the checked worksheet answer'] : []),
    ...(label === 'goal' ? numberStatementProblems(text, spokenNumbers(`${item.question} ${step.question} ${step.hint}`)) : []),
    ...(label !== 'goal' && inEnglishOnly(text, item) ? ['must be in Chinese; keep only the English key words'] : []),
  ];
};

export const goalProblems = (step: TeachStep, item: TeachItem): string[] => fieldProblems('goal', step.goal, step, item, false);

export const togetherShapeProblems = (text: string | undefined, label: string): string[] =>
  text && (countQuestions(text) !== SPOKEN_LIMITS.noQuestions || splitSentences(text).length !== SPOKEN_LIMITS.togetherSentences)
    ? [`${label} must be one statement without a question`] : [];

export const togetherLineProblems = (text: string, step: TeachStep, item: TeachItem, last: boolean): string[] =>
  [...togetherShapeProblems(text, 'together'), ...numberStatementProblems(text, spokenNumbers(`${item.question} ${step.question} ${step.hint}`)), ...fieldProblems('together', text, step, item, last)];
