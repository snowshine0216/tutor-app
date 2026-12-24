import { join } from 'node:path';
import { backupAndPrune } from './backup.ts';
import { bumpFail } from './decide.ts';
import { currentSha, pointCurrent, pruneReleases } from './release.ts';
import { restoreDatabase } from './restore.ts';
import { readState, writeState } from './state.ts';
import type { Io, State } from './types.ts';

const crashed = (error: unknown): boolean => error instanceof Error && error.message.startsWith('crash:');

export const tryRestore = (io: Io, backup: string | null, aside: string, host: Io = io): boolean => {
  if (!backup) return true;
  try {
    restoreDatabase(io.layout.dbFile, backup, aside, () => host.interrupt('restore-aside'));
    host.interrupt('restore-renamed');
    return true;
  } catch (error) {
    if (crashed(error)) throw error;
    io.log('the database was not restored');
    return false;
  }
};

export const startIfSafe = async (io: Io, hadDb: boolean): Promise<void> => {
  if (hadDb && !io.exists(io.layout.dbFile)) throw new Error('refusing to start: database file missing');
  await io.startLive();
};

export const tryStartLive = async (io: Io): Promise<boolean> => {
  try { await io.startLive(); return true; }
  catch (error) {
    if (crashed(error)) throw error;
    io.log(error instanceof Error ? error.message : 'could not start the live release');
    return false;
  }
};

export const switchRelease = async (io: Io, state: State, sha: string): Promise<{ state: State; code: number }> => {
  const pending = { ...state, phase: 'before-start' as const, candidate: sha, backup: null };
  writeState(io.layout, pending);
  await io.stopLive();
  try { return await switchAfterStop(io, pending, sha); }
  catch (error) { return switchFailed(io, readState(io.layout), sha, error); }
};

const switchFailed = async (io: Io, pending: State, sha: string, error: unknown): Promise<{ state: State; code: number }> => {
  if (crashed(error)) throw error;
  const pointed = currentSha(io.layout) === sha;
  if (pointed && pending.phase === 'switching') return rollback(io, pending, sha);
  if (pointed) pointCurrent(io.layout, pending.live);
  if (pending.live) await startIfSafe(io, Boolean(pending.backup) || io.exists(io.layout.dbFile));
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
  const starting = { ...pending, phase: 'switching' as const, backup };
  writeState(io.layout, starting);
  await io.startLive();
  io.interrupt('after-start');
  if (await io.liveHealthy()) return succeed(io, starting, sha, backup);
  throw new Error(`candidate ${sha} is unhealthy`);
};

const succeed = (io: Io, state: State, sha: string, backup: string): { state: State; code: number } => {
  const next = { ...state, live: sha, previous: state.live, phase: 'idle' as const, candidate: null, backup };
  try { writeState(io.layout, next); }
  catch { io.log('state write failed; phase stays switching'); return { state: { ...state, backup }, code: 1 }; }
  try { pruneReleases(io.layout, [sha, state.live ?? sha]); }
  catch { io.log('prune failed after a healthy switch'); }
  io.log(`deployed ${sha}`);
  return { state: next, code: 0 };
};

export const beginRollback = (io: Io, state: State, sha: string): State => {
  const next = { ...state, phase: 'rolling-back' as const, candidate: sha, failed: bumpFail(state.failed, sha) };
  writeState(io.layout, next);
  return next;
};

const rollback = async (io: Io, state: State, sha: string): Promise<{ state: State; code: number }> => {
  const pending = beginRollback(io, state, sha);
  io.interrupt('during-rollback');
  await io.stopLive();
  const restored = tryRestore(io, state.backup, join(io.layout.dataDir, `failed-${sha}`), io);
  if (restored) markRestored(io, pending);
  return { state: await finishRollback(io, pending, restored), code: 1 };
};

export const markRestored = (io: Io, state: State): void => {
  if (state.backup && state.phase !== 'restored') writeState(io.layout, { ...state, phase: 'restored' });
};

const startPrevious = async (io: Io, state: State): Promise<boolean> => {
  pointCurrent(io.layout, state.live);
  if (!state.live) return false;
  if (!io.exists(io.layout.dbFile) && state.backup) return false;
  return (await tryStartLive(io)) && (await io.liveHealthy());
};

export const finishRollback = async (io: Io, state: State, restored: boolean): Promise<State> => {
  const healthy = await startPrevious(io, state);
  const phase = restored || healthy ? 'idle' as const : 'rolling-back' as const;
  const next = { ...state, phase, candidate: phase === 'idle' ? null : state.candidate };
  writeState(io.layout, next);
  if (!healthy) io.log(`rollback unhealthy: previous release ${state.live ?? 'none'} is not healthy`);
  else if (restored) io.log(`rolled back ${state.candidate}`);
  else io.log(`rolled back ${state.candidate}; the database was not restored`);
  return next;
};
