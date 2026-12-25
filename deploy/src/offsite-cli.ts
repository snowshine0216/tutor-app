import { spawnSync } from 'node:child_process';
import { offsiteAlive } from './offsite-lock.ts';
import { runOffsite } from './offsite.ts';
import type { OffsiteKind } from './offsite-errors.ts';

const cmdlineOf = (pid: number): string => {
  const linux = spawnSync('cat', [`/proc/${pid}/cmdline`], { encoding: 'utf8' });
  if (linux.status === 0 && linux.stdout) return linux.stdout.replace(/\0/g, ' ');
  return spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).stdout ?? '';
};

const kind = process.argv[2];
if (kind !== 'database' && kind !== 'photos') {
  console.error('usage: offsite-cli.ts database|photos');
  process.exit(2);
}

const controller = new AbortController();
const abort = () => { controller.abort(); };
process.on('SIGTERM', abort);
process.on('SIGINT', abort);

const code = await runOffsite(kind as OffsiteKind, {
  settingsPath: process.env.TUTOR_OFFSITE_ENV ?? '/etc/tutor/offsite.env',
  dataDir: process.env.TUTOR_DATA_DIR ?? '/var/lib/tutor/data',
  stateDir: process.env.TUTOR_OFFSITE_STATE ?? '/var/lib/tutor-offsite',
  alive: (pid) => offsiteAlive(pid, cmdlineOf),
  signal: controller.signal,
});
process.exit(code);
