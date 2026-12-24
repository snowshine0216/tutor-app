// Server: /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts <backup.sqlite> <database.sqlite> <service>
import { checkIntegrity } from './backup.ts';
import { isPaused } from './pause.ts';
import { restoreDatabase } from './restore.ts';
import { productionIo } from './production.ts';
import { startUnit, stopUnit } from './systemd.ts';
import { runSystemctl } from './spawn.ts';

export type RestoreInput = {
  backup: string;
  database: string;
  service: string;
  paused: boolean;
  stop: () => Promise<void>;
  start: () => Promise<void>;
  inactive: () => Promise<boolean>;
};

export const restoreFromBackup = async (input: RestoreInput): Promise<void> => {
  if (!checkIntegrity(input.backup)) throw new Error(`restore refused: backup failed integrity_check`);
  if (input.service === 'tutor.service' && !input.paused) throw new Error('restore refused: pause tutor deploys first');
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
  await restoreFromBackup({
    backup, database, service, paused: isPaused(io.layout),
    stop: () => stopUnit(runSystemctl, service),
    start: () => startUnit(runSystemctl, service),
    inactive: async () => runSystemctl(['is-active', service]).stdout.trim() !== 'active',
  });
};

if (process.argv[1]?.endsWith('restore-cli.ts')) await cli();
