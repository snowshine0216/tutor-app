import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

const tearBackup = (world: World): string | null => {
  const backup = stateOf(world).backup;
  if (!backup) return null;
  copyFileSync(backup, `${backup}.intact`);
  writeFileSync(backup, 'torn');
  return backup;
};

const clearCrash = (world: World): void => {
  world.crashAt.point = null;
  world.io.alive = () => false;
};

export const crashThenRecover = async (world: World, point: string, cmd: 'run' | 'rollback', extra: Extra, kept: string[]): Promise<void> => {
  applyExtra(world, extra, liveSha(world));
  world.crashAt.point = point;
  const pending = cmd === 'run' ? runDeploy(world.io) : dispatch('rollback', world.io);
  await pending.then(() => undefined, () => undefined);
  clearCrash(world);
  await recoverUntil(world, kept, extra === 'restore-once' ? tearBackup(world) : null);
};

const settledEnough = (world: World): boolean => {
  if (!existsSync(world.layout.dbFile) || !world.running.live) return false;
  if (liveCanBeHealthy(world)) return alignedIdle(world);
  return ['idle', 'rolling-back'].includes(stateOf(world).phase);
};

const recoverUntil = async (world: World, kept: string[], torn: string | null): Promise<void> => {
  chmodSync(world.layout.backupDir, 0o700);
  for (let n = 0; n < 6; n += 1) {
    noteIfHealthy(world, kept);
    await runDeploy(world.io).catch(() => undefined);
    if (torn && n === 0) copyFileSync(`${torn}.intact`, torn);
    if (settledEnough(world)) break;
  }
  noteIfHealthy(world, kept);
};

const alignedIdle = (world: World): boolean =>
  world.running.live && world.running.sha === currentOf(world) && currentOf(world) === stateOf(world).live && stateOf(world).phase === 'idle';

const liveCanBeHealthy = (world: World): boolean => world.health[stateOf(world).live] !== false;

const assertMatrix = (world: World, tip: string, kept: readonly string[], restoreFault: boolean): void => {
  const state = stateOf(world);
  if (!existsSync(world.layout.dbFile)) throw new Error('live database missing');
  if (existsSync(world.layout.current) && !world.running.live) throw new Error('app stopped');
  if (liveCanBeHealthy(world) && !alignedIdle(world)) throw new Error(`unaligned idle live=${state.live} phase=${state.phase} run=${world.running.sha}`);
  if (!liveCanBeHealthy(world) && state.phase !== 'rolling-back' && !alignedIdle(world)) {
    throw new Error(`phase ${state.phase} with no healthy release`);
  }
  if (switchesTo(world, tip) > 3) throw new Error(`switches ${switchesTo(world, tip)}`);
  const notes = readNotes(world.layout.dbFile);
  if (!kept.every((note) => notes.includes(note))) throw new Error(`lost note in ${kept.filter((note) => !notes.includes(note)).join(',')}`);
  const adopted = restoreFault && alignedIdle(world) && liveCanBeHealthy(world) && world.running.sha !== tip
    && world.logs.includes('the database was not restored');
  if (notes.includes(BAD_RELEASE_NOTE) && !adopted) throw new Error(`restore left ${BAD_RELEASE_NOTE} in the live database`);
};

const BAD_RELEASE_NOTE = 'written-by-bad-release';

const withBadReleaseWrites = (world: World, tip: string): World => ({
  ...world,
  io: { ...world.io, startLive: async () => {
    const wasRunning = world.running.live;
    await world.io.startLive();
    if (!wasRunning && world.running.sha === tip && !world.health[tip]) writeNote(world.layout.dbFile, BAD_RELEASE_NOTE);
  } },
});

const prepareTip = (world: World, healthy: boolean): string => {
  world.health[tipSeed] = healthy;
  return tipSeed;
};

export const runAutoCase = async (point: string, healthy: boolean, extra: Extra): Promise<void> => {
  const setup = matrixWorld();
  const tip = prepareTip(setup, healthy);
  const world = withBadReleaseWrites(setup, tip);
  const kept = ['first-answer'];
  try {
    await crashThenRecover(world, point, 'run', extra, kept);
    assertMatrix(world, tip, kept, extra === 'restore-once');
  } catch (error) { throw new Error(`${point} (candidate healthy=${healthy}, fault=${extra}): ${(error as Error).message}`); }
  finally {
    chmodSync(world.layout.backupDir, 0o700);
    rmSync(world.root, { recursive: true, force: true });
  }
};

export const runManualCase = async (point: string, healthy: boolean): Promise<void> => {
  const world = matrixWorld();
  prepareTip(world, true);
  await runDeploy(world.io);
  writeNote(world.layout.dbFile, 'after-deploy');
  const previous = stateOf(world).previous ?? liveSha(world);
  world.health[previous] = healthy;
  const kept = ['first-answer', 'after-deploy'];
  await crashThenRecover(world, point, 'rollback', 'none', kept);
  assertMatrix(world, previous, kept, false);
  chmodSync(world.layout.backupDir, 0o700);
  rmSync(world.root, { recursive: true, force: true });
};

const interruptRollback = async (world: World): Promise<void> => {
  world.crashAt.point = 'during-rollback';
  try { await runDeploy(world.io); }
  catch (error) { if ((error as Error).message === 'crash:during-rollback') return; throw error; }
  finally { clearCrash(world); }
  throw new Error('did not interrupt rollback');
};

export const runHealthyFallbackCase = async (): Promise<void> => {
  const setup = matrixWorld();
  const live = liveSha(setup);
  setup.health[live] = false;
  const tip = prepareTip(setup, false);
  const world = withBadReleaseWrites(setup, tip);
  try {
    await interruptRollback(world);
    const torn = tearBackup(world);
    if (!torn) throw new Error('missing rollback backup');
    await runDeploy(world.io);
    if (stateOf(world).phase !== 'rolling-back' || world.running.sha !== live) throw new Error('old release did not take over after restore failure');
    copyFileSync(`${torn}.intact`, torn);
    world.health[live] = true;
    writeNote(world.layout.dbFile, 'served-after-failed-restore');
    await runDeploy(world.io);
    assertMatrix(world, tip, ['first-answer', 'served-after-failed-restore', BAD_RELEASE_NOTE], true);
  } finally { rmSync(world.root, { recursive: true, force: true }); }
};
