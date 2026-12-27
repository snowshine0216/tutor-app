// Pure validator for a teaching plan before the child hears anything (SPEC §4.3).
import type { NumberRule } from '../grades';
import {
  ackLine, clarifyLine, closingLine, endDontKnowLine, endLine, englishZhLine,
  missTwiceLine, nextLine, silenceLine, softMissLine, startLine, stepQuestion, togetherAdvanceLine,
} from './lines';
import {
  ALLOW_LAST_STEP_ANSWER, checkSpokenLine, countQuestions, earlyContentProblems, hasDisallowedChinese, hasFalseEquation, learnedProblem, leaksFinalAnswer, noteTitleGivesAnswer,
  mentionsEnglishKeyWord, mentionsLearned, splitSentences, SPOKEN_LIMITS, translatesWholeEnglishQuestion,
} from './utterance';
import { numberStatementProblems } from './number-statements';
import { checkProblems, finalCheckMatches, hasAnswerOverlap, worksheetKeyAgrees } from './plan-check';
import { MAX_PLAN_STEPS, MIN_PLAN_STEPS, type NoteState, type TalkLanguage, type TeachItem, type TeachPlan, type TeachStep } from './types';

const stepTexts = (s: TeachStep) => [s.question, s.hint, s.together, s.questionZh ?? '', s.hintZh ?? '', s.togetherZh ?? ''];

const togetherProblems = (text: string | undefined, label: string): string[] =>
  text && (countQuestions(text) !== SPOKEN_LIMITS.noQuestions || splitSentences(text).length !== SPOKEN_LIMITS.togetherSentences)
    ? [`${label} must be one statement without a question`] : [];

const stepStructureProblems = (step: TeachStep, i: number, item: TeachItem, rule?: NumberRule): string[] => [
  ...(!step.goal.trim() || !step.question.trim() || !step.hint.trim() || !step.together.trim() ? [`step ${i + 1}: empty required field`] : []),
  ...(countQuestions(step.question) === SPOKEN_LIMITS.questions ? [] : [`step ${i + 1}: expected exactly 1 question, got ${countQuestions(step.question)}`]),
  ...(countQuestions(step.hint) === SPOKEN_LIMITS.questions ? [] : [`step ${i + 1}: hint must be exactly 1 question, got ${countQuestions(step.hint)}`]),
  ...(item.kind === 'english' && !step.questionZh?.trim() ? [`step ${i + 1}: English item requires questionZh`] : []),
  ...(item.kind === 'english' && hasDisallowedChinese(step.question, item) ? [`step ${i + 1}: English question must not contain Chinese`] : []),
  ...(item.kind === 'english' && hasDisallowedChinese(step.hint, item) ? [`step ${i + 1}: English hint must not contain Chinese`] : []),
  ...(item.kind === 'english' && hasDisallowedChinese(step.together, item) ? [`step ${i + 1}: English together must not contain Chinese`] : []),
  ...(item.kind === 'english' && !step.hintZh?.trim() ? [`step ${i + 1}: English item requires hintZh`] : []),
  ...(item.kind === 'english' && !step.togetherZh?.trim() ? [`step ${i + 1}: English item requires togetherZh`] : []),
  ...(item.kind === 'english' && step.questionZh && countQuestions(step.questionZh) !== SPOKEN_LIMITS.questions ? [`step ${i + 1}: questionZh must be exactly 1 question`] : []),
  ...(item.kind === 'english' && step.hintZh && countQuestions(step.hintZh) !== SPOKEN_LIMITS.questions ? [`step ${i + 1}: hintZh must be exactly 1 question`] : []),
  ...togetherProblems(step.together, `step ${i + 1}: together`),
  ...togetherProblems(step.togetherZh, `step ${i + 1}: togetherZh`),
  ...checkProblems(step.check, `step ${i + 1} check`, item, step.questionZh ?? step.question, rule),
  ...checkProblems(step.hintCheck, `step ${i + 1} hint check`, item, step.hintZh ?? step.hint, rule),
  ...stepTexts(step).flatMap((t) => numberStatementProblems(t).map((p) => `step ${i + 1}: ${p} in "${t}"`)),
];

const namesLearnedNote = (plan: TeachPlan, item: TeachItem): boolean => {
  const topic = item.note?.topic ?? '';
  return plan.steps.some((s) => {
    const question = stepQuestion(s, 'zh');
    return mentionsLearned(question) && question.includes(topic);
  });
};

const noteProblems = (plan: TeachPlan, item: TeachItem): string[] => {
  const validNote = Boolean(plan.noteFits && item.note && plan.noteId === item.note.id);
  const idProblem = plan.noteFits
    ? (validNote ? [] : ['noteFits is true but noteId does not match item note'])
    : (plan.noteId === null ? [] : ['noteFits is false but noteId is not null']);
  const learnedAllowed = validNote && item.note?.state === 'learned';
  const allText = [plan.closingQuestion, ...plan.steps.flatMap((s) => [s.goal, ...stepTexts(s)])];
  const containsAnswer = noteTitleGivesAnswer(item);
  return [
    ...idProblem,
    ...new Set(allText.flatMap((text) => learnedProblem(text, learnedAllowed ? 'learned' : 'none', item.note?.topic)
      .map((p) => p.startsWith('says') ? `plan ${p}` : p))),
    ...(learnedAllowed && !containsAnswer && !namesLearnedNote(plan, item) ? ['learned note topic must be named with 我们学过 in a step'] : []),
    ...(containsAnswer && item.note && plan.steps.slice(0, -1).some((s) =>
      [s.goal, ...stepTexts(s)].some((t) => t.toLowerCase().includes(item.note!.topic.toLowerCase())))
      ? ['the note title contains the answer; only name it in the last step or omit it'] : []),
  ];
};

const stepSources = (step: TeachStep): readonly string[] => [step.check, step.hintCheck].flatMap((check) =>
  check?.kind === 'calc' ? [check.expr, String(check.expected)] : []);

const earlyStepProblems = (step: TeachStep, item: TeachItem, i: number, last: boolean): string[] => {
  const fields = Object.entries({ goal: step.goal, question: step.question, hint: step.hint, together: step.together,
    questionZh: step.questionZh, hintZh: step.hintZh, togetherZh: step.togetherZh });
  return fields.flatMap(([label, field]) => {
    if (!field) return [];
    const ctx = { item, currentStep: step, numberSources: stepSources(step), noteState: 'none' as const };
    const early = !last || !ALLOW_LAST_STEP_ANSWER;
    const problems = [
      ...(early && leaksFinalAnswer(field, item) ? ['leaks the final answer; use a clue or ask for the result instead'] : []),
      ...(early ? earlyContentProblems(field, ctx) : []),
      ...(label === 'goal' ? numberStatementProblems(field) : []),
    ];
    return problems.map((p) => `step ${i + 1} ${label}: ${p}`);
  });
};

const kindProblems = (plan: TeachPlan, item: TeachItem): string[] => {
  const first = plan.steps[0];
  if (!first) return [];
  if (item.kind === 'math_en') {
    const spoken = stepQuestion(first, 'zh');
    return [
      ...(translatesWholeEnglishQuestion(spoken, item) ? ['step 1: translates the whole English question'] : []),
      ...(mentionsEnglishKeyWord(spoken, item) ? [] : ['step 1: maths in English must start with English key words']),
    ];
  }
  return item.kind === 'english' && hasDisallowedChinese(first.question, item) ? ['step 1: English question must start in English'] : [];
};

const closingProblems = (plan: TeachPlan, item: TeachItem): string[] => [
  ...(countQuestions(plan.closingQuestion) === SPOKEN_LIMITS.questions ? [] : [`closingQuestion: expected 1 question, got ${countQuestions(plan.closingQuestion)}`]),
  ...(hasFalseEquation(plan.closingQuestion) ? ['closingQuestion: false calculation'] : []),
  ...(item.kind === 'english' && hasDisallowedChinese(plan.closingQuestion, item) ? ['closingQuestion: English item must not contain Chinese'] : []),
];

const checkLine = (label: string, text: string, ctx: Parameters<typeof checkSpokenLine>[1]): string[] =>
  checkSpokenLine(text, ctx).map((p) => `${label}: ${p}`);

const stepLineProblems = (plan: TeachPlan, item: TeachItem, step: TeachStep, i: number, lang: TalkLanguage, noteState: NoteState | 'none'): string[] => {
  const isLast = i === plan.steps.length - 1;
  const ctx = { item, language: lang, isLastStep: isLast, answerRevealed: false, noteState, currentStep: step, numberSources: stepSources(step), understandingDone: i > 0 };
  const q = stepQuestion(step, lang);
  const nextStep = isLast ? null : plan.steps[i + 1]!;
  return [
    ...(i === 0 ? checkLine(`start/${lang}`, startLine(item, step, lang), { ...ctx, worksheetOpening: true }) : checkLine(`step ${i + 1} next/${lang}`, nextLine(step, lang), ctx)),
    ...checkLine(`step ${i + 1} soft_miss/${lang}`, softMissLine(step, lang), ctx),
    ...checkLine(`step ${i + 1} miss_twice/${lang}`, missTwiceLine(item, step, lang), ctx),
    ...checkLine(`step ${i + 1} together/${lang}`, togetherAdvanceLine(step, nextStep, plan.closingQuestion, lang), { ...ctx, numberSources: [...stepSources(step), ...(nextStep ? [nextStep.question, nextStep.questionZh ?? ''] : [])], understandingDone: true, isLastStep: isLast || i + 1 === plan.steps.length - 1, answerRevealed: isLast }),
    ...checkLine(`step ${i + 1} silence/${lang}`, silenceLine(q, lang), ctx),
    ...checkLine(`step ${i + 1} unclear/${lang}`, clarifyLine(q, lang), ctx),
    ...checkLine(`step ${i + 1} ack/${lang}`, ackLine(q, lang), ctx),
    ...(item.kind === 'english' && lang === 'zh' ? checkLine(`step ${i + 1} english_zh`, englishZhLine(step), ctx) : []),
  ];
};

const spokenLineProblems = (plan: TeachPlan, item: TeachItem): string[] => {
  const first = plan.steps[0];
  if (!first) return [];
  const noteState: NoteState | 'none' = plan.noteFits && item.note && plan.noteId === item.note.id ? item.note.state : 'none';
  const topic = noteState !== 'none' ? item.note?.topic : undefined;
  const langs: TalkLanguage[] = item.kind === 'english' ? ['en', 'zh'] : ['zh'];
  return langs.flatMap((lang) => {
    const endCtx = { item, language: lang, isLastStep: true, answerRevealed: true, noteState, understandingDone: true };
    return [
      ...plan.steps.flatMap((s, i) => stepLineProblems(plan, item, s, i, lang, noteState)),
      ...checkLine(`closing/${lang}`, closingLine(item, plan.closingQuestion, false, lang), endCtx),
      ...checkLine(`closing_together/${lang}`, closingLine(item, plan.closingQuestion, true, lang), endCtx),
      ...checkLine(`end/${lang}`, endLine(item, topic, lang), { ...endCtx, allowNoQuestion: true }),
      ...checkLine(`end_dont_know/${lang}`, endDontKnowLine(item, first, lang), { ...endCtx, allowNoQuestion: true }),
    ];
  });
};

export const planProblems = (plan: TeachPlan, item: TeachItem, rule?: NumberRule): string[] => {
  const count = plan.steps.length;
  const last = plan.steps[count - 1];
  return [
    ...(count < MIN_PLAN_STEPS || count > MAX_PLAN_STEPS ? [`plan must have ${MIN_PLAN_STEPS} to ${MAX_PLAN_STEPS} steps (got ${count})`] : []),
    ...(worksheetKeyAgrees(item) ? [] : ['worksheet key disagrees with the calculator']),
    ...plan.steps.flatMap((s, i) => stepStructureProblems(s, i, item, rule)),
    ...(last && hasAnswerOverlap(last.check) ? ['last step answer overlaps a wrong answer'] : []),
    ...(last && !finalCheckMatches(last, item) ? ['last step does not give the right final answer or accepts a competing answer'] : []),
    ...closingProblems(plan, item),
    ...noteProblems(plan, item),
    ...plan.steps.flatMap((step, i) => earlyStepProblems(step, item, i, i === count - 1)),
    ...kindProblems(plan, item),
    ...spokenLineProblems(plan, item),
  ];
};
