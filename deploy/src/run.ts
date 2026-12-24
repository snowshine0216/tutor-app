import { bumpFail, decideTip } from './decide.ts';
import { descendsFrom, fetchMain } from './git.ts';
import { acquireLock, releaseLock } from './lock.ts';
import { buildRelease, preflightRelease } from './prepare.ts';
import { recover, requireHistory } from './recover.ts';
import { isPaused } from './pause.ts';
import { rebuildBrokenState, readState, writeState } from './state.ts';
import { switchRelease } from './switch.ts';
import type { Io, State } from './types.ts';

const crashed = (error: unknown): boolean => error instanceof Error && error.message.startsWith('crash:');

export const runDeploy = async (io: Io): Promise<number> => {
  if (!acquireLock(io)) return 0;
  let crash = false;
  try {
    io.interrupt('after-lock');
    return await runLocked(io);
  } catch (error) {
    crash = crashed(error);
    if (crash) throw error;
    io.log(error instanceof Error ? error.message : 'deploy failed');
    return 1;
  } finally {
    if (!crash) releaseLock(io);
  }
};

const runLocked = async (io: Io): Promise<number> => {
  const current = rebuildBrokenState(io.layout, io.log);
  if (isPaused(io.layout) && (current.phase === 'idle' || current.phase === 'preparing')) {
    requireHistory(io, current);
    return 0;
  }
  const recovered = await recover(io, current);
  if (recovered.phase !== 'idle') return 1;
  if (current.phase === 'rolling-back' || current.phase === 'restored') return 1;
  if (current.candidate && recovered.failed[current.candidate] !== current.failed[current.candidate]) return 1;
  if (isPaused(io.layout)) return 0;
  if (!io.exists(io.layout.envFile)) { io.log('waiting for /etc/tutor/tutor.env'); return 0; }
  const tip = fetchMain(io.layout, io.upstream);
  io.interrupt('after-fetch');
  return applyTip(io, recovered, tip);
};

const applyTip = async (io: Io, state: State, tip: string): Promise<number> => {
  const descends = state.live === null || descendsFrom(io.layout, state.live, tip);
  const decision = decideTip({ tip, live: state.live, failCount: state.failed[tip] ?? 0, descends, blocked: state.blocked });
  if (decision.action === 'idle') return 0;
  if (decision.action === 'refuse') { io.log(decision.reason); return 1; }
  return deployTip(io, state, decision.sha);
};

const deployTip = async (io: Io, state: State, sha: string): Promise<number> => {
  writeState(io.layout, { ...state, phase: 'preparing', candidate: sha });
  try {
    await buildRelease(io, sha);
    await preflightRelease(io, sha);
  } catch (error) {
    writeState(io.layout, { ...state, phase: 'idle', candidate: null, failed: bumpFail(state.failed, sha) });
    throw error;
  }
  try {
    return (await switchRelease(io, { ...state, phase: 'preparing', candidate: sha }, sha)).code;
  } catch (error) {
    if (crashed(error)) throw error;
    const now = readState(io.layout);
    if (now.phase !== 'rolling-back' && now.phase !== 'restored') {
      writeState(io.layout, { ...now, failed: bumpFail(now.failed, sha) });
    }
    throw error;
  }
};
