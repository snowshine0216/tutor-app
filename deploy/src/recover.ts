import { currentSha } from './release.ts';
import { rollback } from './switch.ts';
import { writeState } from './state.ts';
import type { Io, State } from './types.ts';

export const ensureRunning = async (io: Io): Promise<void> => {
  if (!(await io.idleHealthy())) await io.startLive();
};

const finishSwitch = (io: Io, state: State): State => {
  const next = { ...state, live: state.candidate, previous: state.live, phase: 'idle' as const, candidate: null };
  writeState(io.layout, next);
  return next;
};

export const recover = async (io: Io, state: State): Promise<State> => {
  if (state.phase === 'idle' || state.phase === 'preparing') {
    await ensureRunning(io);
    if (state.phase === 'preparing') writeState(io.layout, { ...state, phase: 'idle', candidate: null });
    return { ...state, phase: 'idle', candidate: null };
  }
  await io.startLive();
  const healthyNew = state.phase === 'switching' && currentSha(io.layout) === state.candidate && (await io.liveHealthy());
  if (healthyNew) return finishSwitch(io, state);
  if (state.candidate) return (await rollback(io, state, state.candidate)).state;
  await ensureRunning(io);
  writeState(io.layout, { ...state, phase: 'idle' });
  return { ...state, phase: 'idle' };
};
