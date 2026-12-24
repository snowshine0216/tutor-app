import { join } from 'node:path';
import { backupAndPrune } from './backup.ts';
import { bumpFail } from './decide.ts';
import { pointCurrent, pruneReleases } from './release.ts';
import { restoreDatabase } from './restore.ts';
import { writeState } from './state.ts';
import type { Io, State } from './types.ts';

export const switchRelease = async (io: Io, state: State, sha: string): Promise<{ state: State; code: number }> => {
  const pending = { ...state, phase: 'switching' as const, candidate: sha, backup: null };
  writeState(io.layout, pending);
  await io.stopLive();
  try { return await switchAfterStop(io, pending, sha); }
  catch (error) { await io.startLive(); throw error; }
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
  if (state.backup) restoreDatabase(io.layout.dbFile, state.backup, join(io.layout.dataDir, `failed-${sha}`));
  if (state.live) pointCurrent(io.layout, state.live);
  await io.startLive();
  const failed = { ...state, failed: bumpFail(state.failed, sha), phase: 'idle' as const, candidate: null };
  writeState(io.layout, failed);
  if (await io.liveHealthy()) { io.log(`rolled back ${sha}`); return { state: failed, code: 0 }; }
  io.log(`rollback unhealthy: previous release ${state.live ?? 'none'} is not healthy`);
  return { state: failed, code: 1 };
};
