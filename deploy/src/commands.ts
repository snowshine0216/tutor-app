import { backupAndPrune } from './backup.ts';
import { acquireLock, releaseLock } from './lock.ts';
import { isPaused, setPauseFile } from './pause.ts';
import { finishManualRollback } from './recover.ts';
import { formatOffsiteStatusLines, readOffsiteStatus } from './offsite-status.ts';
import { pointCurrent } from './release.ts';
import { readState, rebuildBrokenState, writeState } from './state.ts';
import { runDeploy } from './run.ts';
import type { Io, State } from './types.ts';

export const COMMANDS = ['run', 'status', 'pause', 'resume', 'rollback'] as const;
export const LOCK_BUSY = 'a deploy is running; try again in a few minutes';

export const dispatch = async (cmd: string, io: Io): Promise<number> => {
  if (!(COMMANDS as readonly string[]).includes(cmd)) { io.log(`unknown command ${cmd}`); return 1; }
  if (cmd === 'run') return runDeploy(io);
  if (cmd === 'status') return status(io);
  if (cmd === 'pause') return withLock(io, () => setPaused(io, true));
  if (cmd === 'resume') return withLock(io, () => setPaused(io, false));
  return rollbackCmd(io);
};

const withLock = async (io: Io, fn: () => number): Promise<number> => {
  if (!acquireLock(io)) { io.log(LOCK_BUSY); return 1; }
  try { return fn(); } finally { releaseLock(io); }
};

const status = (io: Io): number => {
  const state = rebuildBrokenState(io.layout, io.log);
  io.log(`live ${state.live ?? 'none'}`);
  io.log(`previous ${state.previous ?? 'none'}`);
  io.log(`paused ${isPaused(io.layout) ? 'yes' : 'no'}`);
  io.log(`phase ${state.phase}`);
  io.log(`failed ${JSON.stringify(state.failed)}`);
  io.log(`backup ${state.backup ?? 'none'}`);
  const offsite = io.layout.offsiteStatus ? readOffsiteStatus(io.layout.offsiteStatus) : { kind: 'missing' as const };
  for (const line of formatOffsiteStatusLines(offsite)) io.log(line);
  return 0;
};

const setPaused = (io: Io, paused: boolean): number => {
  const state = rebuildBrokenState(io.layout, io.log);
  setPauseFile(io.layout, paused);
  if (!paused) writeState(io.layout, { ...state, failed: {} });
  const pending = paused && state.phase !== 'idle' ? '; recovery is pending' : '';
  io.log(`${paused ? 'paused' : 'resumed'}${pending}`);
  return 0;
};

const rollbackCmd = async (io: Io): Promise<number> => {
  if (!acquireLock(io)) { io.log(LOCK_BUSY); return 1; }
  try { return await rollbackLocked(io); } finally { releaseLock(io); }
};

const idleWithDatabase = (io: Io): State | undefined => {
  if (!io.exists(io.layout.dbFile)) return undefined;
  try {
    const state = readState(io.layout);
    return state.phase === 'idle' ? state : undefined;
  } catch { return undefined; }
};

const rollbackLocked = async (io: Io): Promise<number> => {
  const state = idleWithDatabase(io);
  if (!state) { io.log('rollback refused: wait for the next automatic run, then check status'); return 1; }
  if (!state.previous) { io.log('rollback failed: no previous release'); return 1; }
  if (state.previous === state.blocked) {
    io.log('rollback refused: the previous release is the blocked one; merge a fix and resume');
    return 1;
  }
  try { await backupFirst(io); }
  catch (error) {
    if (error instanceof Error && error.message.startsWith('crash:')) throw error;
    io.log(`rollback backup failed: ${error instanceof Error ? error.message : 'unknown'}`);
    return 1;
  }
  await beginManualRollback(io, state);
  const next = await finishManualRollback(io, state);
  return reportRollback(io, next);
};

const backupFirst = async (io: Io): Promise<void> => {
  io.interrupt('rollback-backup');
  await backupAndPrune({ source: io.layout.dbFile, folder: io.layout.backupDir, days: 14, now: io.now() });
};

const beginManualRollback = async (io: Io, state: State): Promise<void> => {
  writeState(io.layout, { ...state, phase: 'manual-rollback', candidate: state.live });
  io.interrupt('rollback-phase');
  await io.stopLive();
  io.interrupt('rollback-stop');
  pointCurrent(io.layout, state.previous!);
  io.interrupt('rollback-current');
};

const reportRollback = async (io: Io, state: State): Promise<number> => {
  io.interrupt('rollback-state');
  await io.startLive();
  io.interrupt('rollback-start');
  if (await io.liveHealthy()) { io.log(`rolled back to ${state.live}`); return 0; }
  io.log(`rollback unhealthy: previous release ${state.live} is not healthy`);
  return 1;
};
