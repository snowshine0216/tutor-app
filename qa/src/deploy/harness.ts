import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { commitPush, initUpstream, shaOf } from './git-fixture';
import { readNotes, writeNote } from './db-fixture';
import type { Io, Layout, SpawnCall } from '../../../deploy/src/types';

export type World = {
  root: string;
  work: string;
  layout: Layout;
  io: Io;
  logs: string[];
  spawns: SpawnCall[];
  health: Record<string, boolean>;
  running: { live: boolean; sha: string | null };
  crashAt: { point: string | null };
  preflightEnvs: Record<string, string>[];
};

const layoutOf = (root: string): Layout => ({
  repoGit: join(root, 'repo.git'),
  releases: join(root, 'releases'),
  current: join(root, 'current'),
  dataDir: join(root, 'data'),
  dbFile: join(root, 'data', 'tutor.sqlite'),
  stateDir: join(root, 'state'),
  backupDir: join(root, 'backups'),
  nodeBin: '/opt/tutor/node/bin',
  livePort: 18787,
  preflightPort: 18788,
  envFile: join(root, 'tutor.env'),
  buildHome: join(root, 'tutor-build-home'),
  preflightRoot: join(root, 'preflight'),
});

const fakeRun = (world: World, call: SpawnCall) => {
  world.spawns.push(call);
  const cmd = call.argv.join(' ');
  if (cmd.includes('npm ci') || cmd.includes('npm run build')) {
    mkdirSync(join(call.cwd, 'web', 'dist'), { recursive: true });
    writeFileSync(join(call.cwd, 'web', 'dist', 'index.html'), '<html>tutor</html>');
    return { status: 0, stdout: '', stderr: '' };
  }
  return { status: 0, stdout: '', stderr: '' };
};

const spawnBareHead = (bare: string): string =>
  spawnSync('git', ['--git-dir', bare, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();

const placeCopy = (copied: { work: string; bare: string; skipWork?: boolean; sharedBare?: boolean }, work: string, bare: string): void => {
  if (!copied.skipWork) cpSync(copied.work, work, { recursive: true });
  else mkdirSync(work);
  if (!copied.sharedBare) cpSync(copied.bare, bare, { recursive: true });
};

export const makeWorld = (copied?: { work: string; bare: string; skipWork?: boolean; sharedBare?: boolean }): World => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-deploy-'));
  const work = join(root, 'work');
  const bare = copied?.sharedBare ? copied.bare : join(root, 'upstream.git');
  if (copied) placeCopy(copied, work, bare);
  else initUpstream(root);
  const layout = layoutOf(root);
  [layout.releases, layout.dataDir, layout.stateDir, layout.backupDir, layout.buildHome, layout.preflightRoot].forEach((d) => mkdirSync(d, { recursive: true }));
  writeFileSync(layout.envFile, 'TUTOR_PUBLIC_HOST=tutor.example.com\n');
  writeNote(layout.dbFile, 'first-answer');
  const sha = copied?.skipWork || copied?.sharedBare ? spawnBareHead(bare) : shaOf(work);
  mkdirSync(join(layout.releases, sha), { recursive: true });
  symlinkSync(join(layout.releases, sha), layout.current);
  writeFileSync(join(layout.stateDir, 'state.json'), `${JSON.stringify({ live: sha, previous: null, failed: {}, paused: false, phase: 'idle', candidate: null, backup: null, blocked: null })}\n`);
  const world = { root, work, layout, logs: [] as string[], spawns: [] as SpawnCall[], health: { [sha]: true } as Record<string, boolean>, running: { live: true, sha }, crashAt: { point: null as string | null }, preflightEnvs: [] as Record<string, string>[], io: null as unknown as Io };
  world.io = ioOf(world, bare);
  return world;
};

const currentSha = (world: World): string => basename(readlinkSync(world.layout.current));

const liveIo = (world: World) => ({
  stopLive: async () => { world.running.live = false; world.running.sha = null; },
  startLive: async () => {
    if (world.running.live) return;
    world.running.live = true;
    world.running.sha = currentSha(world);
  },
  liveHealthy: async () => world.running.live && world.health[world.running.sha ?? ''] !== false,
  idleHealthy: async () => world.running.live && world.health[world.running.sha ?? ''] !== false,
});

const ioOf = (world: World, bare: string): Io => ({
  layout: world.layout, upstream: bare, pid: 4242, alive: (pid) => pid === 4242,
  now: () => new Date('2026-12-24T03:30:00+08:00'),
  log: (line) => { world.logs.push(line); },
  interrupt: (point) => { if (world.crashAt.point === point) throw new Error(`crash:${point}`); },
  run: async (call) => fakeRun(world, call),
  ...liveIo(world),
  startPreflight: async (opts) => { world.preflightEnvs.push({ ...opts.env }); return { stop: async () => undefined, exited: () => false }; },
  preflightOk: async () => true, exists: (path) => existsSync(path), chown: () => undefined, chmod: () => undefined,
});

export const tipOf = (world: World): string => shaOf(world.work);
export const liveSha = (world: World): string => JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).live;
export const currentOf = (world: World): string => currentSha(world);
export const runningSha = (world: World): string | null => world.running.sha;
export const aligned = (world: World): boolean =>
  world.running.live && runningSha(world) === currentOf(world) && currentOf(world) === liveSha(world);
export const notes = (world: World): string[] => readNotes(world.layout.dbFile);
export const pushTip = (world: World, text: string): string => commitPush(world.work, text);

export const rebootApp = async (io: Io, enabled: boolean): Promise<void> => {
  await io.stopLive();
  if (enabled && io.exists(io.layout.current)) await io.startLive();
};
