import { spawn } from 'node:child_process';
import { join } from 'node:path';

export type ChildProc = {
  kill: (signal?: NodeJS.Signals) => boolean;
  exitCode: number | null;
  signalCode?: NodeJS.Signals | null;
  once: (event: 'exit', fn: () => void) => void;
};

export const childExited = (child: { exitCode: number | null; signalCode?: NodeJS.Signals | null }): boolean =>
  child.exitCode !== null || child.signalCode != null;

export type PreflightSpawn = (bin: string, args: readonly string[], opts: { cwd: string; env: Record<string, string> }) => ChildProc;

export const startPreflightProcess = async (
  spawnFn: PreflightSpawn,
  opts: { nodeBin: string; release: string; env: Record<string, string> },
): Promise<ChildProc> =>
  spawnFn('runuser', ['-u', 'tutor', '--', join(opts.nodeBin, 'node'), '--import', 'tsx', 'src/main.ts'], {
    cwd: join(opts.release, 'backend'),
    env: opts.env,
  });

export const realPreflightSpawn: PreflightSpawn = (bin, args, opts) =>
  spawn(bin === 'runuser' ? '/usr/sbin/runuser' : bin, [...args], { cwd: opts.cwd, env: opts.env, stdio: 'ignore' });

const waitExit = (child: ChildProc, ms: number): Promise<boolean> =>
  new Promise((resolve) => {
    if (childExited(child)) { resolve(true); return; }
    const timer = setTimeout(() => resolve(childExited(child)), ms);
    child.once('exit', () => { clearTimeout(timer); resolve(true); });
  });

export const stopChild = async (child: ChildProc, limitMs: number): Promise<void> => {
  if (childExited(child)) return;
  child.kill('SIGTERM');
  if (await waitExit(child, limitMs)) return;
  child.kill('SIGKILL');
  await waitExit(child, limitMs);
};
