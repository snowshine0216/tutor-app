import { clueTurn } from './turn-statements';
import { finishTalk, say, stepAt } from './engine-state';
import { answerHintLine, revealLine, stepHint } from './lines';
import { immediateChildAction } from './child-language';
import type { EngineEvent, TeachOutput, TeachState } from './types';

const requestLine = (state: TeachState): string => {
  const step = stepAt(state);
  const hint = stepHint(step, state.language);
  return state.awaitingHint ? clueTurn(state.item, step, hint, state.language) : answerHintLine(hint, state.language);
};

export const handleAnswerRequest = (state: TeachState): TeachOutput => {
  if (state.awaitingHow || state.inClosing || state.answerAsked) {
    return finishTalk(state, revealLine(state.item, state.language), 'revealed', true);
  }
  const text = requestLine(state);
  const next: TeachState = {
    ...state, answerAsked: true, awaitingHint: Boolean(stepAt(state).hintCheck), unclearStreak: 0, silenceCount: 0,
  };
  return { state: next, effects: [say(next, text, 'unknown', { returnQuestion: stepHint(stepAt(next), next.language) })] };
};

export const immediateTalkAction = (event: EngineEvent) => {
  if (event.type === 'stop') return 'stop';
  if (event.type === 'reveal_answer' && event.via === 'tap') return 'reveal_answer';
  return event.type === 'child' ? immediateChildAction(event.text) : null;
};
