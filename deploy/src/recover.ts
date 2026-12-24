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

const counted = (state: State): State => {
  const sha = state.candidate ?? 'unknown';
  if ((state.failed[sha] ?? 0) > 0) return state;
  return { ...state, failed: bumpFail(state.failed, sha) };
};

const acceptLive = (io: Io, state: State): State => {
  const next = { ...counted(state), phase: 'idle' as const, candidate: null };
  writeState(io.layout, next);
  return next;
};

const keepDue = (io: Io, state: State, restored: boolean): State => {
  const phase = restored && state.backup ? 'restored' as const : 'rolling-back' as const;
  const next = { ...counted(state), phase };
  writeState(io.layout, next);
  io.log(`rollback unhealthy: previous release ${state.live ?? 'none'} is not healthy`);
  return next;
};

const markRestored = (io: Io, state: State): State => {
  const next = { ...state, phase: 'restored' as const };
  writeState(io.layout, next);
  return next;
};

export const restoreDue = async (io: Io, state: State): Promise<State> => {
  await io.stopLive();
  const restored = state.phase === 'restored' || tryRestore(io, state.backup, join(io.layout.dataDir, `failed-${state.candidate ?? 'unknown'}`), io);
  const marked = restored && state.backup && state.phase !== 'restored' ? markRestored(io, state) : state;
  if (state.live) pointCurrent(io.layout, state.live);
  if (io.exists(io.layout.dbFile)) await io.startLive();
  else if (state.backup) return keepDue(io, marked, restored);
  if (await io.liveHealthy()) return acceptLive(io, marked);
  return keepDue(io, marked, restored);
};

export const finishManualRollback = async (io: Io, state: State): Promise<State> => {
  await stopThenPoint(io, state.previous);
  await startIfSafe(io, io.exists(io.layout.dbFile));
  const next = { ...state, live: state.previous, previous: state.live, phase: 'idle' as const, candidate: null, blocked: state.live };
  writeState(io.layout, next);
  setPauseFile(io.layout, true);
  return next;
};

const liveAccepted = async (io: Io, state: State): Promise<boolean> =>
  currentSha(io.layout) === state.live && io.exists(io.layout.dbFile) && (await io.liveHealthy());

export const recover = async (io: Io, state: State): Promise<State> => {
  if (state.phase === 'manual-rollback') return finishManualRollback(io, state);
  if (state.phase === 'idle' || state.phase === 'preparing') {
    await ensureRunning(io);
    if (state.phase === 'preparing') writeState(io.layout, { ...state, phase: 'idle', candidate: null });
    return { ...state, phase: 'idle', candidate: null };
  }
  if (state.phase === 'rolling-back' && (await liveAccepted(io, state))) return acceptLive(io, state);
  if (state.phase === 'rolling-back' || state.phase === 'restored') return restoreDue(io, state);
  const pointed = currentSha(io.layout) === state.candidate;
  if (state.phase === 'switching' && pointed && (await io.liveHealthy())) return finishSwitch(io, state);
  if (!pointed) return startOld(io, state);
  return restoreDue(io, { ...state, phase: 'rolling-back' });
};
