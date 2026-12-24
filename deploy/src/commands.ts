import { backupAndPrune } from './backup.ts';
import { acquireLock, releaseLock } from './lock.ts';
import { pointCurrent } from './release.ts';
import { readState, writeState } from './state.ts';
import { runDeploy } from './run.ts';
import type { Io } from './types.ts';

export const dispatch = async (cmd: string, io: Io): Promise<number> => {
  if (cmd === 'run') return runDeploy(io);
  if (cmd === 'status') return status(io);
  if (cmd === 'pause') return setPaused(io, true);
  if (cmd === 'resume') return setPaused(io, false);
  if (cmd === 'rollback') return rollbackCmd(io);
  io.log(`unknown command ${cmd}`);
  return 1;
};

const status = (io: Io): number => {
  const state = readState(io.layout);
  io.log(`live ${state.live ?? 'none'}`);
  io.log(`previous ${state.previous ?? 'none'}`);
  io.log(`paused ${state.paused ? 'yes' : 'no'}`);
  return 0;
};

const setPaused = (io: Io, paused: boolean): number => {
  writeState(io.layout, { ...readState(io.layout), paused });
  io.log(paused ? 'paused' : 'resumed');
  return 0;
};

const rollbackCmd = async (io: Io): Promise<number> => {
  if (!acquireLock(io)) return 0;
  try { return await rollbackLocked(io); } finally { releaseLock(io); }
};

const rollbackLocked = async (io: Io): Promise<number> => {
  const state = readState(io.layout);
  if (!state.previous) { io.log('rollback failed: no previous release'); return 1; }
  await backupAndPrune({ source: io.layout.dbFile, folder: io.layout.backupDir, days: 14, now: io.now() });
  await io.stopLive();
  pointCurrent(io.layout, state.previous);
  writeState(io.layout, { ...state, live: state.previous, previous: state.live, paused: true, phase: 'idle' });
  await io.startLive();
  if (await io.liveHealthy()) { io.log(`rolled back to ${state.previous}`); return 0; }
  io.log(`rollback unhealthy: previous release ${state.previous} is not healthy`);
  return 1;
};
