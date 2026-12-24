import type { RunResult } from './types.ts';

export type CtlSpawn = (args: readonly string[]) => RunResult;

const inactive = (result: RunResult): boolean =>
  result.stdout.trim() === 'inactive' || result.stdout.trim() === 'failed' || result.status === 3;

export const stopUnit = async (spawn: CtlSpawn, unit: string): Promise<void> => {
  const stopped = spawn(['stop', unit]);
  if (stopped.status !== 0) throw new Error(`systemctl stop ${unit} failed`);
  const state = spawn(['is-active', unit]);
  if (!inactive(state)) throw new Error(`systemctl stop ${unit}: still not inactive`);
};

export const startUnit = async (spawn: CtlSpawn, unit: string): Promise<void> => {
  spawn(['reset-failed', unit]);
  const started = spawn(['start', unit]);
  if (started.status !== 0) throw new Error(`systemctl start ${unit} failed: ${started.stderr || started.stdout}`);
};
