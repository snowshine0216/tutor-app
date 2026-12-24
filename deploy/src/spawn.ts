import { spawnSync } from 'node:child_process';
import type { RunResult, SpawnCall } from './types.ts';

export const CHILD_TIMEOUT_MS = 10 * 60_000;
export const CHILD_MAX_BUFFER = 16 * 1024 * 1024;

export const runChild = (call: SpawnCall): RunResult => {
  const argv = call.user ? ['-u', call.user, '--', ...call.argv] : [...call.argv];
  const bin = call.user ? '/usr/sbin/runuser' : call.argv[0]!;
  const args = call.user ? argv : call.argv.slice(1);
  const r = spawnSync(bin, args, {
    cwd: call.cwd, env: { ...call.env }, encoding: 'utf8',
    timeout: CHILD_TIMEOUT_MS, maxBuffer: CHILD_MAX_BUFFER,
  });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr || r.error?.message || '' };
};

export const runSystemctl = (args: readonly string[]): RunResult => {
  const r = spawnSync('systemctl', [...args], { encoding: 'utf8', timeout: 30_000 });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};
