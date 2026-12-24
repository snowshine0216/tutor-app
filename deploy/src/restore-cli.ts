// Server: /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts <backup.sqlite> <database.sqlite> <service>
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertBackup } from './inspect.ts';
import { acquireLock, releaseLock } from './lock.ts';
import { isPaused } from './pause.ts';
import { restoreDatabase } from './restore.ts';
import { productionIo } from './production.ts';
import { pointCurrent } from './release.ts';
import { rebuildBrokenState, writeState } from './state.ts';
import { startUnit, stopUnit } from './systemd.ts';
import { runSystemctl } from './spawn.ts';
import type { Io, Phase, State } from './types.ts';

const isRestoreService = (service: string): service is 'tutor.service' | 'phoenix.service' =>
  service === 'tutor.service' || service === 'phoenix.service';

export type RestoreInput = {
  backup: string;
  database: string;
  service: string;
  paused: boolean;
  phase?: Phase;
  lock?: () => boolean;
  unlock?: () => void;
  stop: () => Promise<void>;
  start: () => Promise<void>;
  inactive: () => Promise<boolean>;
  afterRestore?: () => void;
};

export const restoreFromBackup = async (input: RestoreInput): Promise<void> => {
  if (!isRestoreService(input.service)) throw new Error('restore refused: use tutor.service or phoenix.service');
  assertBackup(input.backup, input.service);
  if (input.lock && !input.lock()) throw new Error('restore refused: a deploy is running');
  try { await restoreLocked(input); }
  finally { input.unlock?.(); }
};

const restoreLocked = async (input: RestoreInput): Promise<void> => {
  if (input.service === 'tutor.service' && !input.paused) throw new Error('restore refused: pause tutor deploys first');
  const phase = input.phase ?? 'idle';
  if (input.service === 'tutor.service' && phase !== 'idle' && phase !== 'rolling-back') {
    throw new Error('restore refused: deploy phase must be idle or rolling-back');
  }
  await restoreStopped(input);
};

const restoreStopped = async (input: RestoreInput): Promise<void> => {
  await input.stop();
  if (!(await input.inactive())) throw new Error(`restore refused: ${input.service} is still active`);
  try { restoreDatabase(input.database, input.backup, `${input.database}.aside`); }
  catch (error) {
    if (existsSync(input.database)) await input.start();
    throw error;
  }
  input.afterRestore?.();
  await input.start();
};

const settleRestore = (io: Io, state: State): void => {
  pointCurrent(io.layout, state.live);
  writeState(io.layout, { ...state, phase: 'idle', candidate: null });
};

const cliRestore = async (io: Io, backup: string, database: string, service: string): Promise<void> => {
  const tutor = service === 'tutor.service';
  const state = tutor ? rebuildBrokenState(io.layout, io.log) : undefined;
  const rollback = state?.phase === 'rolling-back' ? state : undefined;
  if (rollback && !rollback.live) throw new Error('restore refused: rollback has no live release');
  await restoreFromBackup({
    backup, database, service, paused: tutor && isPaused(io.layout), phase: state?.phase,
    stop: () => stopUnit(runSystemctl, service),
    start: () => startUnit(runSystemctl, service),
    inactive: async () => runSystemctl(['is-active', service]).stdout.trim() !== 'active',
    afterRestore: rollback ? () => settleRestore(io, rollback) : undefined,
  });
};

const restorePath = (io: Io, database: string, service: string): string => {
  if (!isRestoreService(service)) throw new Error('restore refused: use tutor.service or phoenix.service');
  const expected = service === 'tutor.service' ? io.layout.dbFile : '/var/lib/phoenix/phoenix.sqlite';
  if (resolve(database) !== resolve(expected)) throw new Error(`restore refused: configured database path is ${expected}`);
  return expected;
};

const cli = async (): Promise<void> => {
  const [backup, database, service] = process.argv.slice(2);
  if (!backup || !database || !service) {
    console.error('usage: restore-cli.ts <backup.sqlite> <database.sqlite> <service>');
    process.exit(2);
  }
  const io = productionIo();
  if (service === 'tutor.service' && !acquireLock(io)) { console.error('restore refused: a deploy is running'); process.exit(1); }
  try { await cliRestore(io, backup, restorePath(io, database, service), service); }
  catch (error) {
    console.error(error instanceof Error ? error.message : 'restore failed');
    process.exitCode = 1;
  } finally { if (service === 'tutor.service') releaseLock(io); }
};

if (process.argv[1]?.endsWith('restore-cli.ts')) await cli();
