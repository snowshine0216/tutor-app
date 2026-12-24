import { join } from 'node:path';
import { setPauseFile } from './pause.ts';
import { currentSha, pointCurrent } from './release.ts';
import { restoreDatabase } from './restore.ts';
import { writeState } from './state.ts';
import type { Io, State } from './types.ts';

export const ensureRunning = async (io: Io): Promise<void> => {
  if (!io.exists(io.layout.envFile) || !currentSha(io.layout)) return;
  if (!(await io.idleHealthy())) await io.startLive();
};

const finishSwitch = (io: Io, state: State): State => {
  const next = { ...state, live: state.candidate, previous: state.live, phase: 'idle' as const, candidate: null };
  writeState(io.layout, next);
  return next;
};

const startOld = async (io: Io, state: State): Promise<State> => {
  if (state.live) pointCurrent(io.layout, state.live);
  await io.startLive();
  const next = { ...state, phase: 'idle' as const, candidate: null };
  writeState(io.layout, next);
  return next;
};

const restoreOnce = async (io: Io, state: State): Promise<State> => {
  await io.stopLive();
  if (state.backup && state.phase !== 'restored') {
    restoreDatabase(io.layout.dbFile, state.backup, join(io.layout.dataDir, `failed-${state.candidate ?? 'unknown'}`));
    writeState(io.layout, { ...state, phase: 'restored' });
  }
  return startOld(io, { ...state, phase: 'restored' });
};

const finishManualRollback = async (io: Io, state: State): Promise<State> => {
  if (state.previous) pointCurrent(io.layout, state.previous);
  const next = { ...state, live: state.previous, previous: state.live, phase: 'idle' as const, candidate: null, blocked: state.live };
  writeState(io.layout, next);
  setPauseFile(io.layout, true);
  await io.startLive();
  return next;
};

export const recover = async (io: Io, state: State): Promise<State> => {
  if (state.phase === 'manual-rollback') return finishManualRollback(io, state);
  if (state.phase === 'idle' || state.phase === 'preparing') {
    await ensureRunning(io);
    if (state.phase === 'preparing') writeState(io.layout, { ...state, phase: 'idle', candidate: null });
    return { ...state, phase: 'idle', candidate: null };
  }
  if (state.phase === 'restored') return startOld(io, state);
  const pointed = currentSha(io.layout) === state.candidate;
  if (state.phase === 'switching' && pointed && (await io.liveHealthy())) return finishSwitch(io, state);
  if (!pointed) return startOld(io, state);
  return restoreOnce(io, state);
};
