// Pure lifecycle decisions. Provider I/O and timers stay in the relay adapter.
export type RelayState = Readonly<{ generation: number; closed: boolean; waiting: boolean; awaitingStart?: boolean; toolExtended?: boolean }>;
export type RelayEvent =
  | { type: 'open' | 'close' | 'interrupt' | 'turn' | 'cancel' }
  | { type: 'output' | 'timeout' | 'audioStarted' | 'toolResult'; generation: number };
type RelayEffect = 'armDeadline' | 'cancelDeadline' | 'warnTimeout';
export const initialRelayState: RelayState = { generation: 0, closed: false, waiting: false };
export const isLiveGeneration = (s: RelayState, generation: number) => !s.closed && s.generation === generation;
const extendForTool = (state: RelayState): { state: RelayState; effects: readonly RelayEffect[] } =>
  (state.waiting && !state.toolExtended
    ? { state: { ...state, toolExtended: true }, effects: ['armDeadline'] }
    : { state, effects: [] });

export const transitionRelay = (state: RelayState, event: RelayEvent): { state: RelayState; effects: readonly RelayEffect[] } => {
  if (state.closed) return { state, effects: [] };
  if ('generation' in event && !isLiveGeneration(state, event.generation)) return { state, effects: [] };
  switch (event.type) {
    case 'open': return { state: { generation: state.generation + 1, closed: false, waiting: false }, effects: ['cancelDeadline'] };
    case 'close': return { state: { ...state, closed: true, waiting: false }, effects: ['cancelDeadline'] };
    case 'turn': return { state: { ...state, waiting: true, toolExtended: false }, effects: ['armDeadline'] };
    case 'toolResult': return extendForTool(state);
    case 'cancel': return { state: { ...state, waiting: false, awaitingStart: true }, effects: ['cancelDeadline'] };
    case 'audioStarted': return { state: { ...state, awaitingStart: false }, effects: [] };
    case 'interrupt':
    case 'output': return event.type === 'output' && state.awaitingStart
      ? { state, effects: [] }
      : { state: { ...state, waiting: false }, effects: ['cancelDeadline'] };
    case 'timeout': return state.waiting
      ? { state: { ...state, waiting: false }, effects: ['cancelDeadline', 'warnTimeout'] }
      : { state, effects: [] };
  }
};
