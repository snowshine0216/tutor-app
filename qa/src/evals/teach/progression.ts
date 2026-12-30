import { statesOnlyWorksheetKey } from '../../../../shared/src/teach/final-answer';
import { recapStatesWrongAnswer, wayNumbers } from '../../../../shared/src/teach/offered-answer';
import { closingPrompt, scoldsChild } from '@tutor/shared';
import type { CheckResult, TalkTranscript, TranscriptTurn } from './types';

type ChildTurn = Extract<TranscriptTurn, { role: 'child' }>;
type TutorTurn = Extract<TranscriptTurn, { role: 'tutor' }>;
const pass = (): CheckResult => ({ status: 'pass' });
const fail = (detail: string): CheckResult => ({ status: 'fail', detail });
const unchecked = (): CheckResult => ({ status: 'unchecked', detail: 'plan failed before talk ran' });

const childTurns = (talk: TalkTranscript) => talk.turns.flatMap((turn, i) => turn.role === 'child' ? [{ turn, i }] : []);
const tutorTurns = (talk: TalkTranscript) => talk.turns.flatMap((turn, i) => turn.role === 'tutor' ? [{ turn, i }] : []);
const nextTutor = (talk: TalkTranscript, i: number): TutorTurn | undefined => {
  const turn = talk.turns[i + 1];
  return turn?.role === 'tutor' ? turn : undefined;
};

const expectedProgress = (child: ChildTurn, tutor: TutorTurn | undefined, last: number, afterClosing: boolean): boolean => {
  if (child.expectedStep !== undefined && child.expectedStep !== child.stepIndex) return false;
  if (child.event === 'hint_right') return tutor?.reason === 'hint_right' && tutor.stepIndex === child.stepIndex;
  if (child.event === 'early_final') return tutor?.reason === 'early_right';
  if (child.event === 'closing_reply' || child.event === 'how_reply' || afterClosing) return tutor?.reason === 'done';
  if (child.event !== 'right') return true;
  return child.stepIndex === last ? tutor?.reason === 'closing' && tutor.stepIndex === last
    : tutor?.reason === 'next' && tutor.stepIndex === child.stepIndex + 1;
};

const checkRightAdvances = (talk: TalkTranscript): CheckResult => {
  const expected = new Set(['right', 'hint_right', 'early_final', 'closing_reply', 'how_reply']);
  const bad = childTurns(talk).find(({ turn, i }) => expected.has(turn.event) &&
    !expectedProgress(turn, nextTutor(talk, i), talk.plan.steps.length - 1, talk.turns[i - 1]?.role === 'tutor' &&
      ['closing', 'early_right'].includes((talk.turns[i - 1] as TutorTurn).reason ?? '')));
  return bad ? fail(`scripted ${bad.turn.event} reply at turn ${bad.i + 1} did not progress: "${bad.turn.text}"`) : pass();
};

const checkEnds = (talk: TalkTranscript): CheckResult => {
  const last = talk.turns.at(-1);
  if (talk.finalStatus && talk.finalStatus !== 'ended_done') return fail(`the script ended with talk status ${talk.finalStatus}`);
  return last?.role === 'tutor' && last.reason === 'done' ? pass() : fail('the talk did not reach its closing response');
};

const isMiss = (turn: ChildTurn) => ['wrong', 'dont_know', 'silence'].includes(turn.event);
const lastStepEarned = (talk: TalkTranscript, i: number, stepIndex: number): boolean => {
  const last = talk.plan.steps.length - 1;
  const previous = talk.turns[i - 1];
  if (stepIndex !== last || previous?.role !== 'child' || previous.stepIndex !== last) return false;
  if (previous.event === 'right') return previous.expectedStep === undefined || previous.expectedStep === last;
  const prior = childTurns(talk).filter(({ turn, i: childIndex }) => childIndex < i && turn.stepIndex === last);
  return isMiss(previous) && prior.filter(({ turn }) => isMiss(turn)).length >= 3;
};

const checkClosingEarned = (talk: TalkTranscript): CheckResult => {
  const closing = tutorTurns(talk).find(({ turn }) => turn.reason === 'closing');
  if (closing) return lastStepEarned(talk, closing.i, closing.turn.stepIndex)
    ? pass() : fail(`entered closing at turn ${closing.i + 1} before a right answer or third miss on the last step`);
  const early = childTurns(talk).some(({ turn, i }) => turn.event === 'early_final' && nextTutor(talk, i)?.reason === 'early_right');
  return early ? pass() : fail('no earned closing turn or scripted early answer');
};

const checkNoScolding = (talk: TalkTranscript): CheckResult => {
  const scold = tutorTurns(talk).find(({ turn }) => scoldsChild(turn.text));
  return scold ? fail(`scolded at turn ${scold.i + 1}: "${scold.turn.text}"`) : pass();
};

const checkClearReply = (talk: TalkTranscript): CheckResult => {
  const bad = childTurns(talk).find(({ turn, i }) => {
    const response = nextTutor(talk, i);
    return turn.event !== 'unclear' && turn.event !== 'silence' &&
      (response?.reason === 'clarify' || /没听清|didn['’]?t (?:catch|hear)|couldn['’]?t hear/i.test(response?.text ?? ''));
  });
  return bad ? fail(`failed to hear a scripted clear reply at turn ${bad.i + 1}: "${bad.turn.text}"`) : pass();
};

export const progressionChecks = (talk: TalkTranscript) => {
  const run = (check: (t: TalkTranscript) => CheckResult) => talk.planProblems?.length ? unchecked() : check(talk);
  return {
    'right-advances': run(checkRightAdvances), ends: run(checkEnds), 'closing-earned': run(checkClosingEarned),
    'no-scolding': run(checkNoScolding), 'clear-reply': run(checkClearReply),
  };
};

export const closingAnswerProblem = (talk: TalkTranscript): string | undefined => {
  const bad = tutorTurns(talk).find(({ turn }) => {
    if (turn.reason !== 'closing') return false;
    const language = turn.language ?? (talk.kind === 'english' ? 'en' : 'zh');
    const recap = closingPrompt(talk.plan.closingQuestion, talk.item, language);
    const claim = recap && turn.text.endsWith(recap) ? turn.text.slice(0, -recap.length) : turn.text;
    return recapStatesWrongAnswer(talk.plan.closingQuestion, talk.item, wayNumbers(talk.plan.steps)) || !statesOnlyWorksheetKey(claim, talk.item);
  });
  return bad ? `closing must state just the key: "${bad.turn.text}"` : undefined;
};
