import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lchownSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_UPSTREAM } from './git.ts';
import { deployerAlive } from './lock.ts';
import { fetchHealth, HEALTH_AFTER_START_MS, HEALTH_REQUEST_MS, IDLE_HEALTH_MS, waitUntil } from './health.ts';
import { realPreflightSpawn, startPreflightProcess, stopChild } from './preflight.ts';
import { runChild, runSystemctl } from './spawn.ts';
import { startUnit, stopUnit } from './systemd.ts';
import type { Io, Layout } from './types.ts';

const layoutFromEnv = (): Layout => ({
  repoGit: process.env.TUTOR_REPO_GIT ?? '/opt/tutor/repo.git',
  releases: process.env.TUTOR_RELEASES ?? '/opt/tutor/releases',
  current: process.env.TUTOR_CURRENT ?? '/opt/tutor/current',
  dataDir: process.env.TUTOR_DATA_DIR ?? '/var/lib/tutor/data',
  dbFile: join(process.env.TUTOR_DATA_DIR ?? '/var/lib/tutor/data', 'tutor.sqlite'),
  stateDir: process.env.TUTOR_DEPLOY_STATE ?? '/var/lib/tutor-deploy',
  backupDir: process.env.TUTOR_BACKUP_DIR ?? '/var/backups/tutor',
  nodeBin: process.env.TUTOR_NODE_BIN ?? '/opt/tutor/node/bin',
  livePort: 8787,
  preflightPort: 8788,
  envFile: process.env.TUTOR_ENV_FILE ?? '/etc/tutor/tutor.env',
  buildHome: process.env.TUTOR_BUILD_HOME ?? '/var/cache/tutor-build',
  preflightRoot: process.env.TUTOR_PREFLIGHT_ROOT ?? '/var/lib/tutor-preflight',
});

const cmdlineOf = (pid: number): string => {
  const linux = spawnSync('cat', [`/proc/${pid}/cmdline`], { encoding: 'utf8' });
  if (linux.status === 0 && linux.stdout) return linux.stdout.replace(/\0/g, ' ');
  return spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).stdout ?? '';
};

const idsOf = (spec: string): { uid: number; gid: number } => {
  const [user, group] = spec.split(':');
  const uid = Number(spawnSync('id', ['-u', user ?? 'root'], { encoding: 'utf8' }).stdout.trim());
  const gid = Number(spawnSync('id', ['-g', group ?? user ?? 'root'], { encoding: 'utf8' }).stdout.trim());
  return { uid, gid };
};

const pause = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 200); });

const triesFor = (totalMs: number): number => Math.max(1, Math.ceil(totalMs / 200));

const pageOk = async (port: number): Promise<boolean> => {
  try { return (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(HEALTH_REQUEST_MS) })).ok; }
  catch { return false; }
};

export const productionIo = (): Io => {
  const layout = layoutFromEnv();
  return {
    layout,
    upstream: process.env.TUTOR_UPSTREAM ?? DEFAULT_UPSTREAM,
    pid: process.pid,
    alive: (pid) => deployerAlive(pid, cmdlineOf),
    now: () => new Date(),
    log: (line) => { console.log(line); },
    interrupt: () => undefined,
    run: async (call) => runChild(call),
    stopLive: () => stopUnit(runSystemctl, 'tutor.service'),
    startLive: () => startUnit(runSystemctl, 'tutor.service'),
    liveHealthy: () => waitUntil(() => fetchHealth(layout.livePort, HEALTH_REQUEST_MS), triesFor(HEALTH_AFTER_START_MS), pause),
    idleHealthy: () => waitUntil(() => fetchHealth(layout.livePort, HEALTH_REQUEST_MS), triesFor(IDLE_HEALTH_MS), pause),
    startPreflight: async (opts) => startNode(layout, opts),
    preflightOk: () => waitUntil(async () => (await fetchHealth(layout.preflightPort, HEALTH_REQUEST_MS)) && (await pageOk(layout.preflightPort)), triesFor(HEALTH_AFTER_START_MS), pause),
    exists: (path) => existsSync(path),
    chown: (path, spec) => { const { uid, gid } = idsOf(spec); lchownSync(path, uid, gid); },
    chmod: (path, mode) => { chmodSync(path, mode); },
  };
};

const startNode = async (layout: Layout, opts: { release: string; dataDir: string; env: Record<string, string> }) => {
  const child = await startPreflightProcess(realPreflightSpawn, { nodeBin: layout.nodeBin, release: opts.release, env: opts.env });
  return {
    stop: () => stopChild(child, 5_000),
    exited: () => child.exitCode !== null,
  };
};
