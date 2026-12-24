import { join } from 'node:path';
import { backupAndPrune } from './backup.ts';
import { bumpFail } from './decide.ts';
import { currentSha, pointCurrent, pruneReleases } from './release.ts';
import { restoreDatabase } from './restore.ts';
import { readState, writeState } from './state.ts';
import type { Io, State } from './types.ts';

const crashed = (error: unknown): boolean => error instanceof Error && error.message.startsWith('crash:');

export const tryRestore = (io: Io, backup: string | null, aside: string): boolean => {
  if (!backup) return true;
  try { restoreDatabase(io.layout.dbFile, backup, aside); return true; }
  catch { io.log('the database was not restored'); return false; }
};

export const startIfSafe = async (io: Io, hadDb: boolean): Promise<void> => {
  if (hadDb && !io.exists(io.layout.dbFile)) throw new Error('refusing to start: database file missing');
  await io.startLive();
};

export const switchRelease = async (io: Io, state: State, sha: string): Promise<{ state: State; code: number }> => {
  const pending = { ...state, phase: 'switching' as const, candidate: sha, backup: null };
  writeState(io.layout, pending);
  await io.stopLive();
  try { return await switchAfterStop(io, pending, sha); }
  catch (error) { return switchFailed(io, { ...pending, backup: readState(io.layout).backup }, sha, error); }
};

const switchFailed = async (io: Io, pending: State, sha: string, error: unknown): Promise<{ state: State; code: number }> => {
  if (crashed(error)) throw error;
  if (currentSha(io.layout) === sha) return rollback(io, pending, sha);
  await startIfSafe(io, io.exists(io.layout.dbFile));
  throw error;
};

const switchAfterStop = async (io: Io, pending: State, sha: string): Promise<{ state: State; code: number }> => {
  io.interrupt('after-stop');
  const backup = io.exists(io.layout.dbFile)
    ? await backupAndPrune({ source: io.layout.dbFile, folder: io.layout.backupDir, days: 14, now: io.now() })
    : '';
  writeState(io.layout, { ...pending, backup });
  io.interrupt('after-backup');
  pointCurrent(io.layout, sha);
  io.interrupt('after-current');
  await io.startLive();
  io.interrupt('after-start');
  if (await io.liveHealthy()) return succeed(io, pending, sha, backup);
  return rollback(io, { ...pending, backup }, sha);
};

const succeed = (io: Io, state: State, sha: string, backup: string): { state: State; code: number } => {
  const next = { ...state, live: sha, previous: state.live, phase: 'idle' as const, candidate: null, backup };
  writeState(io.layout, next);
  pruneReleases(io.layout, [sha, state.live ?? sha]);
  io.log(`deployed ${sha}`);
  return { state: next, code: 0 };
};

export const rollback = async (io: Io, state: State, sha: string): Promise<{ state: State; code: number }> => {
  writeState(io.layout, { ...state, phase: 'rolling-back', candidate: sha });
  io.interrupt('during-rollback');
  await io.stopLive();
  const hadDb = io.exists(io.layout.dbFile) || Boolean(state.backup);
  const restored = tryRestore(io, state.backup, join(io.layout.dataDir, `failed-${sha}`));
  if (state.live) pointCurrent(io.layout, state.live);
  await startIfSafe(io, hadDb);
  return finishRollback(io, state, sha, restored);
};

const finishRollback = async (io: Io, state: State, sha: string, restored: boolean): Promise<{ state: State; code: number }> => {
  const healthy = await io.liveHealthy();
  if (!restored && !healthy) return keepRolling(io, state, sha);
  const failed = { ...state, failed: bumpFail(state.failed, sha), phase: 'idle' as const, candidate: null };
  writeState(io.layout, failed);
  if (healthy) { io.log(restored ? `rolled back ${sha}` : `rolled back ${sha}; the database was not restored`); return { state: failed, code: 1 }; }
  io.log(`rollback unhealthy: previous release ${state.live ?? 'none'} is not healthy`);
  return { state: failed, code: 1 };
};

const keepRolling = (io: Io, state: State, sha: string): { state: State; code: number } => {
  const next = { ...state, phase: 'rolling-back' as const, candidate: sha };
  writeState(io.layout, next);
  io.log(`rollback unhealthy: previous release ${state.live ?? 'none'} is not healthy`);
  return { state: next, code: 1 };
};
