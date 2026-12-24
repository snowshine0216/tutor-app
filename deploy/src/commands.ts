import { backupAndPrune } from './backup.ts';
import { acquireLock, releaseLock } from './lock.ts';
import { isPaused, setPauseFile } from './pause.ts';
import { pointCurrent } from './release.ts';
import { readState, writeState } from './state.ts';
import { runDeploy } from './run.ts';
import type { Io, State } from './types.ts';

export const LOCK_BUSY = 'a deploy is running; try again in a few minutes';

export const dispatch = async (cmd: string, io: Io): Promise<number> => {
  if (cmd === 'run') return runDeploy(io);
  if (cmd === 'status') return status(io);
  if (cmd === 'pause') return withLock(io, () => setPaused(io, true));
  if (cmd === 'resume') return withLock(io, () => setPaused(io, false));
  if (cmd === 'rollback') return rollbackCmd(io);
  io.log(`unknown command ${cmd}`);
  return 1;
};

const withLock = async (io: Io, fn: () => number): Promise<number> => {
  if (!acquireLock(io)) { io.log(LOCK_BUSY); return 1; }
  try { return fn(); } finally { releaseLock(io); }
};

const status = (io: Io): number => {
  const state = readState(io.layout);
  io.log(`live ${state.live ?? 'none'}`);
  io.log(`previous ${state.previous ?? 'none'}`);
  io.log(`paused ${isPaused(io.layout) ? 'yes' : 'no'}`);
  io.log(`phase ${state.phase}`);
  io.log(`failed ${JSON.stringify(state.failed)}`);
  io.log(`backup ${state.backup ?? 'none'}`);
  return 0;
};

const setPaused = (io: Io, paused: boolean): number => {
  setPauseFile(io.layout, paused);
  if (!paused) writeState(io.layout, { ...readState(io.layout), failed: {} });
  io.log(paused ? 'paused' : 'resumed');
  return 0;
};

const rollbackCmd = async (io: Io): Promise<number> => {
  if (!acquireLock(io)) { io.log(LOCK_BUSY); return 1; }
  try { return await rollbackLocked(io); } finally { releaseLock(io); }
};

const rollbackLocked = async (io: Io): Promise<number> => {
  const state = readState(io.layout);
  if (!state.previous) { io.log('rollback failed: no previous release'); return 1; }
  await beginManualRollback(io, state);
  return finishManualRollback(io, state);
};

const beginManualRollback = async (io: Io, state: State): Promise<void> => {
  writeState(io.layout, { ...state, phase: 'manual-rollback', candidate: state.live });
  io.interrupt('rollback-phase');
  if (io.exists(io.layout.dbFile)) await backupAndPrune({ source: io.layout.dbFile, folder: io.layout.backupDir, days: 14, now: io.now() });
  io.interrupt('rollback-backup');
  await io.stopLive();
  io.interrupt('rollback-stop');
  pointCurrent(io.layout, state.previous!);
  io.interrupt('rollback-current');
};

const finishManualRollback = async (io: Io, state: State): Promise<number> => {
  writeState(io.layout, { ...state, live: state.previous, previous: state.live, phase: 'idle', blocked: state.live, candidate: null });
  io.interrupt('rollback-state');
  setPauseFile(io.layout, true);
  await io.startLive();
  io.interrupt('rollback-start');
  if (await io.liveHealthy()) { io.log(`rolled back to ${state.previous}`); return 0; }
  io.log(`rollback unhealthy: previous release ${state.previous} is not healthy`);
  return 1;
};
