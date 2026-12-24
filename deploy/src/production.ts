import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { DEFAULT_UPSTREAM } from './git.ts';
import { waitUntil } from './health.ts';
import type { Io, Layout, SpawnCall } from './types.ts';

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
});

const run = async (call: SpawnCall) => {
  const argv = call.user ? ['-u', call.user, '--', ...call.argv] : [...call.argv];
  const bin = call.user ? 'runuser' : call.argv[0]!;
  const args = call.user ? argv : call.argv.slice(1);
  const r = spawnSync(bin, args, { cwd: call.cwd, env: { ...call.env }, encoding: 'utf8' });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};

const systemctl = (args: readonly string[]): void => {
  spawnSync('systemctl', [...args], { encoding: 'utf8' });
};

const healthy = async (port: number): Promise<boolean> => {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await res.json() as { ok?: boolean };
    return res.ok && body.ok === true;
  } catch { return false; }
};

export const productionIo = (): Io => {
  const layout = layoutFromEnv();
  return {
    layout,
    upstream: process.env.TUTOR_UPSTREAM ?? DEFAULT_UPSTREAM,
    pid: process.pid,
    alive: (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } },
    now: () => new Date(),
    log: (line) => { console.log(line); },
    interrupt: () => undefined,
    run,
    stopLive: async () => { systemctl(['stop', 'tutor.service']); },
    startLive: async () => { systemctl(['start', 'tutor.service']); },
    liveHealthy: () => waitUntil(() => healthy(layout.livePort), 25, pause),
    startPreflight: async (opts) => startNode(layout, opts),
    preflightOk: () => waitUntil(async () => (await healthy(layout.preflightPort)) && (await pageOk(layout.preflightPort)), 25, pause),
  };
};

const pageOk = async (port: number): Promise<boolean> => {
  try { return (await fetch(`http://127.0.0.1:${port}/`)).ok; } catch { return false; }
};

const pause = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 200); });

const startNode = async (layout: Layout, opts: { release: string; dataDir: string; env: Record<string, string> }) => {
  const child = spawn('runuser', ['-u', 'tutor', '--', join(layout.nodeBin, 'node'), '--import', 'tsx', 'src/main.ts'], {
    cwd: join(opts.release, 'backend'), env: opts.env, stdio: 'ignore',
  });
  return { stop: async () => { child.kill('SIGTERM'); } };
};
