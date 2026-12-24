import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { backupDatabase } from './backup.ts';
import { childEnv, preflightEnv } from './env.ts';
import { exportRelease } from './git.ts';
import { chmodTree, chownTree, cleanRelease } from './owners.ts';
import { currentSha } from './release.ts';
import { readState } from './state.ts';
import type { Io } from './types.ts';

export const preflightDir = (layout: Io['layout'], sha: string): string => join(layout.preflightRoot, sha);

const keepFolders = (io: Io): string[] => {
  const state = readState(io.layout);
  return [state.live, state.previous, currentSha(io.layout)].flatMap((sha) => (sha ? [join(io.layout.releases, sha)] : []));
};

export const buildRelease = async (io: Io, sha: string): Promise<string> => {
  const dest = join(io.layout.releases, sha);
  cleanRelease(dest, keepFolders(io));
  exportRelease(io.layout, sha);
  io.interrupt('after-export');
  mkdirSync(io.layout.buildHome, { recursive: true });
  chownTree(dest, 'tutor-build:tutor-build', io.chown);
  const env = childEnv(io.layout.nodeBin, io.layout.buildHome);
  await runBuild(io, dest, env);
  chownTree(dest, 'root:root', io.chown);
  chmodTree(dest, 0o755, 0o644, io.chmod);
  io.interrupt('after-build');
  return dest;
};

const tail = (result: { stdout: string; stderr: string }): string =>
  `${result.stdout}\n${result.stderr}`.trim().split('\n').slice(-40).join('\n');

const runBuild = async (io: Io, dest: string, env: Record<string, string>): Promise<void> => {
  const ci = await io.run({ user: 'tutor-build', argv: ['npm', 'ci', '--ignore-scripts'], cwd: dest, env });
  if (ci.status !== 0) throw new Error(`build failed: npm ci\n${tail(ci)}`);
  const built = await io.run({ user: 'tutor-build', argv: ['npm', 'run', 'build'], cwd: dest, env });
  if (built.status !== 0) throw new Error(`build failed: npm run build\n${tail(built)}`);
};

export const preflightRelease = async (io: Io, sha: string): Promise<void> => {
  const dataDir = preflightDir(io.layout, sha);
  mkdirSync(dataDir, { recursive: true });
  io.chown(dataDir, 'tutor:tutor');
  if (existsSync(io.layout.dbFile)) await backupDatabase(io.layout.dbFile, join(dataDir, 'tutor.sqlite'));
  const env = preflightEnv(io.layout.nodeBin, io.layout.buildHome, dataDir, io.layout.preflightPort);
  const child = await io.startPreflight({ release: join(io.layout.releases, sha), dataDir, env });
  try { await assertPreflight(io, child); }
  finally {
    await child.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
  io.interrupt('after-preflight');
};

const assertPreflight = async (io: Io, child: { exited?: () => boolean }): Promise<void> => {
  if (child.exited?.()) throw new Error('preflight failed: child exited');
  if (!(await io.preflightOk())) throw new Error('preflight failed');
  if (child.exited?.()) throw new Error('preflight failed: child exited');
};
