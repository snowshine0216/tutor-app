import { bumpFail } from './decide.ts';
import { setPauseFile } from './pause.ts';
import { currentSha, pointCurrent } from './release.ts';
import { startIfSafe, tryRestore } from './switch.ts';
import { writeState } from './state.ts';
import type { Io, State } from './types.ts';
import { join } from 'node:path';

export const stopThenPoint = async (io: Io, sha: string | null): Promise<void> => {
  await io.stopLive();
  if (sha) pointCurrent(io.layout, sha);
};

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
  await stopThenPoint(io, state.live);
  await startIfSafe(io, io.exists(io.layout.dbFile) || Boolean(state.backup));
  const next = { ...state, phase: 'idle' as const, candidate: null };
  writeState(io.layout, next);
  return next;
};

const restoreOnce = async (io: Io, state: State): Promise<State> => {
  await io.stopLive();
  const hadDb = io.exists(io.layout.dbFile) || Boolean(state.backup);
  const restored = state.phase === 'restored' || tryRestore(io, state.backup, join(io.layout.dataDir, `failed-${state.candidate ?? 'unknown'}`));
  if (restored && state.backup && state.phase !== 'restored') writeState(io.layout, { ...state, phase: 'restored' });
  if (state.live) pointCurrent(io.layout, state.live);
  await startIfSafe(io, hadDb);
  if (!restored && !(await io.liveHealthy())) return keepRollingBack(io, state);
  if (!restored) writeState(io.layout, { ...state, failed: bumpFail(state.failed, state.candidate ?? 'unknown'), phase: 'idle', candidate: null });
  return finishRestored(io, { ...state, phase: restored ? 'restored' : 'idle' });
};

const finishRestored = async (io: Io, state: State): Promise<State> => {
  const next = { ...state, phase: 'idle' as const, candidate: null };
  writeState(io.layout, next);
  return next;
};

const keepRollingBack = (io: Io, state: State): State => {
  const next = { ...state, phase: 'rolling-back' as const };
  writeState(io.layout, next);
  io.log(`rollback unhealthy: previous release ${state.live ?? 'none'} is not healthy`);
  return next;
};

export const finishManualRollback = async (io: Io, state: State): Promise<State> => {
  await stopThenPoint(io, state.previous);
  await startIfSafe(io, io.exists(io.layout.dbFile));
  const next = { ...state, live: state.previous, previous: state.live, phase: 'idle' as const, candidate: null, blocked: state.live };
  writeState(io.layout, next);
  setPauseFile(io.layout, true);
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
