import { offTopicTurn } from './turn-statements';
import { ackLine, closingLine, closingPrompt, howPrompt, nextLine, stepHint, stepQuestion, togetherAdvanceLine } from './lines';
import type { SayReason, TeachEffect, TeachOutput, TeachState, TeachStep } from './types';

const noteMentioned = (state: TeachState, text: string): boolean =>
  state.noteNamed || Boolean(state.activeNote && text.toLowerCase().includes(state.activeNote.topic.toLowerCase()));

export const markNote = (state: TeachState, text: string): TeachState =>
  state.noteNamed || !noteMentioned(state, text) ? state : { ...state, noteNamed: true };

const stepMentionsNote = (state: TeachState, step: TeachStep): boolean =>
  [step.goal, step.question, step.questionZh ?? '', step.together, step.togetherZh ?? ''].some((t) => noteMentioned(state, t));

export const stepAt = (state: TeachState, index = state.stepIndex): TeachStep => {
  const step = state.plan.steps[index] ?? state.plan.steps[0];
  if (!step) throw new Error('Teach plan has no steps');
  return step;
};

export const currentPrompt = (state: TeachState): string => {
  if (state.awaitingHow) return howPrompt(state.language);
  if (state.inClosing) return closingPrompt(state.plan.closingQuestion, state.item, state.language);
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
  kind: 'end', reason, revealAnswer, ...(revealAnswer && reason !== 'revealed' && state.noteNamed && state.activeNote ? { knowledgePoint: state.activeNote.topic } : {}),
});

export const closingPromptAgain = (state: TeachState, kind: 'ack_only' | 'off_topic'): TeachOutput => {
  const next: TeachState = { ...state, closingPrompted: true };
  const q = currentPrompt(next);
  if (kind === 'off_topic') {
    const redirect = offTopicTurn(next.turns, next.lastOffTopic, q, next.language);
    return { state: { ...next, lastOffTopic: redirect.index }, effects: [say(next, redirect.text, 'off_topic', { returnQuestion: q })] };
  }
  return { state: next, effects: [say(next, ackLine(q, next.language), 'ack_only', { returnQuestion: q })] };
};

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
  const doneStep = stepAt(state);
  const base: TeachState = { ...state, misses: 0, unclearStreak: 0, silenceCount: 0, inClosing: true, usedTogether, awaitingHint: false, confused: 0,
    noteNamed: state.noteNamed || stepMentionsNote(state, doneStep) };
  const closingQ = closingPrompt(state.plan.closingQuestion, state.item, base.language);
  const text = viaTogether
    ? togetherAdvanceLine(doneStep, null, closingQ, base.language)
    : closingLine(state.item, closingQ, usedTogether, base.language);
  const next = markNote(base, text);
  return { state: next, effects: [say(next, text, 'closing')] };
};

export const advanceStep = (state: TeachState, viaTogether: boolean): TeachOutput => {
  if (state.stepIndex >= state.plan.steps.length - 1) return advanceToClosing(state, viaTogether);
  const prevStep = stepAt(state);
  const stepIndex = state.stepIndex + 1;
  const language = state.item.kind === 'english' ? (state.stayZh ? 'zh' : 'en') : state.language;
  const base: TeachState = { ...state, stepIndex, misses: 0, unclearStreak: 0, silenceCount: 0, language, confused: 0,
    usedTogether: state.usedTogether || viaTogether, awaitingHint: false, noteNamed: state.noteNamed || stepMentionsNote(state, prevStep) };
  const text = viaTogether
    ? togetherAdvanceLine(prevStep, stepAt(base), state.plan.closingQuestion, state.language, language)
    : nextLine(stepAt(base), language);
  const next = markNote(base, text);
  const spoken = viaTogether ? { ...next, language: state.language } : next;
  return { state: next, effects: [say(spoken, text, viaTogether ? 'together' : 'next')] };
};
