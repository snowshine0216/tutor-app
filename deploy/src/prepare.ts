import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { backupDatabase } from './backup.ts';
import { childEnv, preflightEnv } from './env.ts';
import { exportRelease } from './git.ts';
import type { Io } from './types.ts';

const homeOf = (io: Io): string => join(io.layout.stateDir, 'home');

export const buildRelease = async (io: Io, sha: string): Promise<string> => {
  const dest = exportRelease(io.layout, sha);
  io.interrupt('after-export');
  const env = childEnv(io.layout.nodeBin, homeOf(io));
  const ci = await io.run({ user: 'tutor-build', argv: ['npm', 'ci', '--ignore-scripts'], cwd: dest, env });
  if (ci.status !== 0) throw new Error('build failed: npm ci');
  const built = await io.run({ user: 'tutor-build', argv: ['npm', 'run', 'build'], cwd: dest, env });
  if (built.status !== 0) throw new Error('build failed: npm run build');
  io.interrupt('after-build');
  return dest;
};

export const preflightRelease = async (io: Io, sha: string): Promise<void> => {
  const dataDir = join(io.layout.stateDir, `preflight-${sha}`);
  mkdirSync(dataDir, { recursive: true });
  await backupDatabase(io.layout.dbFile, join(dataDir, 'tutor.sqlite'));
  const env = preflightEnv(io.layout.nodeBin, homeOf(io), dataDir, io.layout.preflightPort);
  const child = await io.startPreflight({ release: join(io.layout.releases, sha), dataDir, env });
  try {
    if (!(await io.preflightOk())) throw new Error('preflight failed');
  } finally {
    await child.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
  io.interrupt('after-preflight');
};
