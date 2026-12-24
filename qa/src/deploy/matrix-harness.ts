import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { backupDatabase } from '../../../deploy/src/backup';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { readNotes, writeNote } from './db-fixture';
import { commitPush, initUpstream, shaOf } from './git-fixture';
import { currentOf, liveSha, makeWorld, type World } from './harness';
export type Extra = 'none' | 'restore-once' | 'backup-fail' | 'start-old-once';

const seedRoot = mkdtempSync(join(tmpdir(), 'tutor-matrix-seed-'));
export const seed = initUpstream(seedRoot);
const liveSeed = shaOf(seed.work);
const tipSeed = commitPush(seed.work, 'matrix-tip');
let serial = 0;

export const POINTS = ['after-lock', 'after-fetch', 'after-export', 'after-build', 'after-preflight', 'after-stop', 'after-backup', 'after-current', 'after-start', 'during-rollback', 'restore-aside', 'restore-renamed'] as const;
export const ROLLBACK = ['rollback-phase', 'rollback-backup', 'rollback-stop', 'rollback-current', 'rollback-state', 'rollback-start'] as const;
export const EXTRAS: Extra[] = ['none', 'restore-once', 'backup-fail', 'start-old-once'];

export const matrixWorld = (): World => {
  const world = makeWorld({ ...seed, skipWork: true, sharedBare: true });
  cpSync(seed.bare, world.layout.repoGit, { recursive: true });
  mkdirSync(join(world.layout.releases, liveSeed), { recursive: true });
  unlinkSync(world.layout.current);
  symlinkSync(join(world.layout.releases, liveSeed), world.layout.current);
  writeFileSync(join(world.layout.stateDir, 'state.json'), `${JSON.stringify({ live: liveSeed, previous: null, failed: {}, paused: false, phase: 'idle', candidate: null, backup: null, blocked: null })}\n`);
  world.health[liveSeed] = true;
  world.running.sha = liveSeed;
  return world;
};

export const stateOf = (world: World) =>
  JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')) as { phase: string; live: string; previous: string | null; failed: Record<string, number>; backup: string | null };

export const switchesTo = (world: World, tip: string): number =>
  world.spawns.filter((call) => call.argv.join(' ').includes('npm ci') && call.cwd.endsWith(tip)).length;

export const noteIfHealthy = (world: World, kept: string[]): void => {
  if (!world.running.live || world.health[world.running.sha ?? ''] === false || !existsSync(world.layout.dbFile)) return;
  serial += 1;
  const note = `serve-${serial}`;
  writeNote(world.layout.dbFile, note);
  kept.push(note);
};

const failStartOnce = (world: World, live: string): void => {
  const start = world.io.startLive;
  let armed = true;
  world.io.startLive = async () => {
    if (armed && currentOf(world) === live) { armed = false; throw new Error('start old failed'); }
    await start();
  };
};

export const applyExtra = (world: World, extra: Extra, live: string): void => {
  if (extra === 'backup-fail') chmodSync(world.layout.backupDir, 0o555);
  if (extra === 'start-old-once') failStartOnce(world, live);
};

const tearBackup = (world: World): void => {
  const backup = stateOf(world).backup;
  if (backup) writeFileSync(backup, 'torn');
};

const repairBackup = async (world: World): Promise<void> => {
  const backup = stateOf(world).backup;
  if (backup && existsSync(world.layout.dbFile)) await backupDatabase(world.layout.dbFile, backup).catch(() => undefined);
};

export const crashThenRecover = async (world: World, point: string, cmd: 'run' | 'rollback', extra: Extra, kept: string[]): Promise<void> => {
  applyExtra(world, extra, liveSha(world));
  world.crashAt.point = point;
  const pending = cmd === 'run' ? runDeploy(world.io) : dispatch('rollback', world.io);
  await pending.then(() => undefined, () => undefined);
  world.crashAt.point = null;
  world.io.alive = () => false;
  writeFileSync(join(world.layout.stateDir, 'lock'), '999999\n');
  if (extra === 'restore-once') tearBackup(world);
  await recoverUntil(world, kept, extra);
};

const settledEnough = (world: World): boolean => {
  if (!existsSync(world.layout.dbFile) || !world.running.live) return false;
  if (liveCanBeHealthy(world)) return alignedIdle(world);
  return ['idle', 'rolling-back', 'restored'].includes(stateOf(world).phase);
};

const recoverUntil = async (world: World, kept: string[], extra: Extra): Promise<void> => {
  chmodSync(world.layout.backupDir, 0o700);
  for (let n = 0; n < 6; n += 1) {
    noteIfHealthy(world, kept);
    await runDeploy(world.io).catch(() => undefined);
    if (extra === 'restore-once' && n === 0) { await repairBackup(world); continue; }
    if (settledEnough(world)) break;
  }
  noteIfHealthy(world, kept);
};

const alignedIdle = (world: World): boolean =>
  world.running.live && world.running.sha === currentOf(world) && currentOf(world) === stateOf(world).live && stateOf(world).phase === 'idle';

const liveCanBeHealthy = (world: World): boolean => world.health[stateOf(world).live] !== false;

export const assertMatrix = (world: World, tip: string, kept: readonly string[]): void => {
  const state = stateOf(world);
  if (!existsSync(world.layout.dbFile)) throw new Error('live database missing');
  if (existsSync(world.layout.current) && !world.running.live) throw new Error('app stopped');
  if (liveCanBeHealthy(world) && !alignedIdle(world)) throw new Error(`unaligned idle live=${state.live} phase=${state.phase} run=${world.running.sha}`);
  if (!liveCanBeHealthy(world) && state.phase !== 'rolling-back' && state.phase !== 'restored' && !alignedIdle(world)) {
    throw new Error(`phase ${state.phase} with no healthy release`);
  }
  if (switchesTo(world, tip) > 3) throw new Error(`switches ${switchesTo(world, tip)}`);
  if (!kept.every((note) => readNotes(world.layout.dbFile).includes(note))) throw new Error(`lost note in ${kept.join(',')}`);
};

export const prepareTip = (world: World, healthy: boolean, _label: string): string => {
  world.health[tipSeed] = healthy;
  return tipSeed;
};

const chunk = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: size }, (_, i) => items.filter((_, n) => n % size === i)).filter((part) => part.length > 0);

const startWorker = (part: unknown, resolve: () => void, reject: (error: Error) => void): void => {
  const worker = new Worker(new URL('./matrix-worker.ts', import.meta.url), { workerData: { jobs: part }, execArgv: ['--import', 'tsx'] });
  worker.on('message', () => resolve());
  worker.on('error', reject);
  worker.on('exit', (code) => { if (code !== 0) reject(new Error(`matrix worker ${code}`)); });
};

const runWorkers = async (jobs: readonly unknown[]): Promise<void> => {
  await Promise.all(chunk(jobs, 6).map((part) => new Promise<void>((resolve, reject) => startWorker(part, resolve, reject))));
};

export const runAutoMatrix = async (): Promise<void> => {
  const jobs = POINTS.flatMap((point) => [true, false].flatMap((healthy) => EXTRAS.map((extra) => ({ kind: 'auto' as const, point, healthy, extra }))));
  await runWorkers(jobs);
};

export const runManualMatrix = async (): Promise<void> => {
  const jobs = ROLLBACK.flatMap((point) => [true, false].map((healthy) => ({ kind: 'manual' as const, point, healthy })));
  await runWorkers(jobs);
};

export const runAutoCase = async (point: string, healthy: boolean, extra: Extra): Promise<void> => {
  const world = matrixWorld();
  const tip = prepareTip(world, healthy, `auto-${point}-${healthy}-${extra}`);
  const kept = ['first-answer'];
  await crashThenRecover(world, point, 'run', extra, kept);
  assertMatrix(world, tip, kept);
  chmodSync(world.layout.backupDir, 0o700);
  rmSync(world.root, { recursive: true, force: true });
};

export const runManualCase = async (point: string, healthy: boolean): Promise<void> => {
  const world = matrixWorld();
  prepareTip(world, true, `manual-${point}-${healthy}`);
  await runDeploy(world.io);
  writeNote(world.layout.dbFile, 'after-deploy');
  const previous = stateOf(world).previous ?? liveSha(world);
  world.health[previous] = healthy;
  const kept = ['first-answer', 'after-deploy'];
  await crashThenRecover(world, point, 'rollback', 'none', kept);
  assertMatrix(world, previous, kept);
  chmodSync(world.layout.backupDir, 0o700);
  rmSync(world.root, { recursive: true, force: true });
};
