// Server: /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts <backup.sqlite> <database.sqlite> <service>
import { assertBackup } from './inspect.ts';
import { acquireLock, releaseLock } from './lock.ts';
import { isPaused } from './pause.ts';
import { restoreDatabase } from './restore.ts';
import { productionIo } from './production.ts';
import { rebuildBrokenState } from './state.ts';
import { startUnit, stopUnit } from './systemd.ts';
import { runSystemctl } from './spawn.ts';
import type { Phase } from './types.ts';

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
};

export const restoreFromBackup = async (input: RestoreInput): Promise<void> => {
  assertBackup(input.backup, input.service);
  if (input.service === 'tutor.service' && !input.paused) throw new Error('restore refused: pause tutor deploys first');
  if (input.service === 'tutor.service' && (input.phase ?? 'idle') !== 'idle') throw new Error('restore refused: deploy phase is not idle');
  if (input.lock && !input.lock()) throw new Error('restore refused: a deploy is running');
  try { await restoreStopped(input); }
  finally { input.unlock?.(); }
};

const restoreStopped = async (input: RestoreInput): Promise<void> => {
  await input.stop();
  if (!(await input.inactive())) throw new Error(`restore refused: ${input.service} is still active`);
  restoreDatabase(input.database, input.backup, `${input.database}.aside`);
  await input.start();
};

const cli = async (): Promise<void> => {
  const [backup, database, service] = process.argv.slice(2);
  if (!backup || !database || !service) {
    console.error('usage: restore-cli.ts <backup.sqlite> <database.sqlite> <service>');
    process.exit(2);
  }
  const io = productionIo();
  try {
    const state = rebuildBrokenState(io.layout, io.log);
    await restoreFromBackup({
      backup, database, service, paused: isPaused(io.layout), phase: state.phase,
      lock: service === 'tutor.service' ? () => acquireLock(io) : undefined,
      unlock: service === 'tutor.service' ? () => releaseLock(io) : undefined,
      stop: () => stopUnit(runSystemctl, service),
      start: () => startUnit(runSystemctl, service),
      inactive: async () => runSystemctl(['is-active', service]).stdout.trim() !== 'active',
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'restore failed');
    process.exit(1);
  }
};

if (process.argv[1]?.endsWith('restore-cli.ts')) await cli();
