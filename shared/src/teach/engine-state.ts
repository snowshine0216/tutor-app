import { closingLine, HOW_PROMPT, nextLine, stepHint, stepQuestion, togetherAdvanceLine } from './lines';
import type { SayReason, TeachEffect, TeachOutput, TeachState, TeachStep } from './types';

export const stepAt = (state: TeachState, index = state.stepIndex): TeachStep => {
  const step = state.plan.steps[index] ?? state.plan.steps[0];
  if (!step) throw new Error('Teach plan has no steps');
  return step;
};

export const currentPrompt = (state: TeachState): string => {
  if (state.awaitingHow) return HOW_PROMPT;
  if (state.inClosing) return state.plan.closingQuestion;
  return (state.awaitingHint ? stepHint : stepQuestion)(stepAt(state), state.language);
};

export const say = (
  state: TeachState,
  text: string,
  reason: SayReason,
  extra: Partial<Extract<TeachEffect, { kind: 'say' }>> = {},
): TeachEffect => ({
  kind: 'say', source: 'plan', text, reason, stepIndex: state.stepIndex, language: state.language, ...extra,
});

export const endWith = (reason: 'done' | 'stopped' | 'max_turns' | 'suspect' | 'revealed', revealAnswer: boolean, state: TeachState): TeachEffect => ({
  kind: 'end', reason, revealAnswer, ...(revealAnswer && state.activeNote ? { knowledgePoint: state.activeNote.topic } : {}),
});

export const finishTalk = (state: TeachState, text: string, reason: 'done' | 'stopped' | 'max_turns' | 'revealed', revealAnswer: boolean): TeachOutput => {
  const status = { done: 'ended_done', stopped: 'ended_stopped', max_turns: 'ended_turns', revealed: 'ended_revealed' } as const;
  const reasonForLine = { done: 'done', stopped: 'stop', max_turns: 'max_turns', revealed: 'revealed' } as const;
  const next: TeachState = { ...state, status: status[reason], awaitingHow: false, inClosing: false, awaitingHint: false, pendingLookupQuery: null };
  return { state: next, effects: [say(next, text, reasonForLine[reason]), endWith(reason, revealAnswer, next)] };
};

export const switchToZh = (state: TeachState): TeachState => {
  if (state.item.kind !== 'english' || state.language === 'zh') return state;
  const zhSwitches = state.zhSwitches + 1;
  return { ...state, language: 'zh', zhSwitches, stayZh: zhSwitches >= 2 };
};

const advanceToClosing = (state: TeachState, viaTogether: boolean): TeachOutput => {
  const usedTogether = state.usedTogether || viaTogether;
  const next: TeachState = { ...state, misses: 0, unclearStreak: 0, silenceCount: 0, inClosing: true, usedTogether, awaitingHint: false };
  const text = viaTogether
    ? togetherAdvanceLine(stepAt(state), null, state.plan.closingQuestion, next.language)
    : closingLine(state.item, state.plan.closingQuestion, usedTogether, next.language);
  return { state: next, effects: [say(next, text, 'closing')] };
};

export const advanceStep = (state: TeachState, viaTogether: boolean): TeachOutput => {
  if (state.stepIndex >= state.plan.steps.length - 1) return advanceToClosing(state, viaTogether);
  const stepIndex = state.stepIndex + 1;
  const language = state.item.kind === 'english' ? (state.stayZh ? 'zh' : 'en') : state.language;
  const next: TeachState = { ...state, stepIndex, misses: 0, unclearStreak: 0, silenceCount: 0, language,
    usedTogether: state.usedTogether || viaTogether, awaitingHint: false };
  const text = viaTogether
    ? togetherAdvanceLine(stepAt(state), stepAt(next), state.plan.closingQuestion, language)
    : nextLine(stepAt(next), language);
  return { state: next, effects: [say(next, text, viaTogether ? 'together' : 'next')] };
};
