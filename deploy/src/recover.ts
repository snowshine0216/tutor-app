import { bumpFail } from './decide.ts';
import { historyMarker, MISSING_HISTORY } from './database-history.ts';
import { setPauseFile } from './pause.ts';
import { currentSha, pointCurrent } from './release.ts';
import { beginRollback, finishRollback, markRestored, startIfSafe, tryRestore, tryStartLive } from './switch.ts';
import { writeState } from './state.ts';
import type { Io, State } from './types.ts';
import { join } from 'node:path';

export const stopThenPoint = async (io: Io, sha: string | null): Promise<void> => {
  await io.stopLive();
  pointCurrent(io.layout, sha);
};

export const requireHistory = (io: Io, state: State): void => {
  if ((state.live || io.exists(historyMarker(io.layout.stateDir))) && !io.exists(io.layout.dbFile)) {
    throw new Error(MISSING_HISTORY);
  }
};

const ensureRunning = async (io: Io, state: State): Promise<void> => {
  requireHistory(io, state);
  if (!io.exists(io.layout.envFile) || !currentSha(io.layout)) return;
  if (!(await io.idleHealthy())) await tryStartLive(io);
};

const finishSwitch = (io: Io, state: State): State => {
  const next = { ...state, live: state.candidate, previous: state.live, phase: 'idle' as const, candidate: null };
  writeState(io.layout, next);
  return next;
};

const startOld = async (io: Io, state: State): Promise<State> => {
  await stopThenPoint(io, state.live);
  if (state.live) await startIfSafe(io, io.exists(io.layout.dbFile) || Boolean(state.backup));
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

const restoreDue = async (io: Io, state: State): Promise<State> => {
  await io.stopLive();
  const alreadyRestored = state.phase === 'restored' && io.exists(io.layout.dbFile);
  const restored = alreadyRestored || tryRestore(io, state.backup, join(io.layout.dataDir, `failed-${state.candidate ?? 'unknown'}`), io);
  const pending = counted(state);
  if (restored) markRestored(io, pending);
  return finishRollback(io, pending, restored);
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
    await ensureRunning(io, state);
    if (state.phase === 'preparing') writeState(io.layout, { ...state, phase: 'idle', candidate: null });
    return { ...state, phase: 'idle', candidate: null };
  }
  if (state.phase === 'rolling-back' && (await liveAccepted(io, state))) return acceptLive(io, state);
  if (state.phase === 'rolling-back' || state.phase === 'restored') return restoreDue(io, state);
  const pointed = currentSha(io.layout) === state.candidate;
  if (state.phase === 'switching' && pointed && (await io.liveHealthy())) return finishSwitch(io, state);
  if (!pointed || state.phase === 'before-start') return startOld(io, state);
  return restoreDue(io, beginRollback(io, state, state.candidate ?? 'unknown'));
};
