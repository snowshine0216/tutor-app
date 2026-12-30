import { REST_LINE, silenceLine } from './lines';
import { finish, speak } from './engine-state';
import { UNDERSTAND_SILENCE_MS, type UnderstandOutput, type UnderstandState } from './types';

export const MAX_HER_TURNS = 40;
export const MAX_SILENT_PROMPTS = 3;

export const onSilence = (state: UnderstandState, elapsedMs: number): UnderstandOutput => {
  if (elapsedMs < UNDERSTAND_SILENCE_MS) return { state, effects: [{ kind: 'wait' }] };
  const silences = state.silences + 1;
  if (silences > MAX_SILENT_PROMPTS) return finish(state, REST_LINE[state.language], 'stopped');
  return speak({ ...state, silences }, silenceLine(state.lastQuestion, state.language), state.lastQuestion);
};

export const onHerTurn = (state: UnderstandState): UnderstandState | UnderstandOutput => {
  const next = { ...state, silences: 0, turns: state.turns + 1 };
  if (next.turns >= MAX_HER_TURNS) return finish(next, REST_LINE[next.language], 'stopped');
  return next;
};

export const isHerTurn = (type: string) => type === 'child' || type === 'tap' || type === 'dont_understand';
