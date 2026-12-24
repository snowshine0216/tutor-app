import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { backupDatabase } from '../../../deploy/src/backup';
import { emptyState, writeState } from '../../../deploy/src/state';
import { writeNote } from './db-fixture';
import { aligned, currentOf, liveSha, makeWorld, notes, pushTip } from './harness';
import './test-timeout';

const stateOf = (world: ReturnType<typeof makeWorld>) =>
  JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')) as { phase: string; failed: Record<string, number>; live: string; backup: string | null };

const crashRollback = async (world: ReturnType<typeof makeWorld>) => {
  world.crashAt.point = 'during-rollback';
  await expect(runDeploy(world.io)).rejects.toThrow('crash:during-rollback');
  world.crashAt.point = null;
  world.io.alive = () => false;
  writeFileSync(join(world.layout.stateDir, 'lock'), '999999\n');
};

const switchesTo = (world: ReturnType<typeof makeWorld>, tip: string): number =>
  world.spawns.filter((call) => call.argv.join(' ').includes('npm ci') && call.cwd.endsWith(tip)).length;

describe('rolling-back still means a restore is due', () => {
  it('counts each unhealthy switch interrupted after start and stops after three', { meta: { guards: ['R292.8'] } }, async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'interrupted-switches');
    world.health[tip] = false;
    for (const count of [1, 2, 3]) {
      world.crashAt.point = 'after-start';
      await expect(runDeploy(world.io)).rejects.toThrow('crash:after-start');
      world.crashAt.point = null;
      world.io.alive = () => false;
      expect(await runDeploy(world.io)).toBe(1);
      expect(stateOf(world).failed[tip]).toBe(count);
    }
    expect(await runDeploy(world.io)).toBe(0);
    expect(switchesTo(world, tip)).toBe(3);
  });

  it('leaves an unhealthy first release stopped and deploys the next good commit', { meta: { guards: ['R292.9'] } }, async () => {
    const world = makeWorld();
    await world.io.stopLive();
    unlinkSync(world.layout.current);
    writeState(world.layout, emptyState());
    const tip = pushTip(world, 'bad-first-install');
    world.health[tip] = false;
    expect(await runDeploy(world.io)).toBe(1);
    expect(existsSync(world.layout.current)).toBe(false);
    expect(world.running.live).toBe(false);
    expect(notes(world)).toEqual(['first-answer']);
    const good = pushTip(world, 'fix-first-install');
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(good);
  });

  it('counts once and deploys the fix when starting the restored release keeps throwing', { meta: { guards: ['R292.10'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, 'old-start-throws');
    world.health[tip] = false;
    const start = world.io.startLive;
    world.io.startLive = async () => {
      if (currentOf(world) === live) throw new Error('old start failed');
      await start();
    };
    expect(await runDeploy(world.io)).toBe(1);
    const settled = stateOf(world);
    const good = pushTip(world, 'fix-old-start');
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(good);
    expect(settled.phase).toBe('idle');
    expect(stateOf(world).failed[tip]).toBe(1);
    expect(aligned(world)).toBe(true);
  });

  it.each(['during the switch', 'after interruption'] as const)(
    'deploys a fixed tip after a successful restore and unhealthy old release %s',
    { meta: { guards: ['R292.3'], cases: [
      'rolling-back still means a restore is due deploys a fixed tip after a successful restore and unhealthy old release during the switch',
      'rolling-back still means a restore is due deploys a fixed tip after a successful restore and unhealthy old release after interruption',
    ] } },
    async (mode) => {
      const world = makeWorld();
      const live = liveSha(world);
      const tip = pushTip(world, 'bad-release');
      world.health[tip] = false;
      world.health[live] = false;
      if (mode === 'after interruption') await crashRollback(world);
      expect(await runDeploy(world.io)).toBe(1);
      const settled = stateOf(world);
      const good = pushTip(world, 'fixed-release');
      expect(await runDeploy(world.io)).toBe(0);
      expect(liveSha(world)).toBe(good);
      expect(aligned(world)).toBe(true);
      expect(settled.phase).toBe('idle');
      expect(settled.failed[tip]).toBe(1);
      expect(world.logs.join('\n')).toContain(`rollback unhealthy: previous release ${live} is not healthy`);
    },
  );

  it('retries a failed restore while the old release is unhealthy and counts at most 3 switches', { meta: { guards: ['R283.1'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, 'retry-restore');
    world.health[tip] = false;
    world.health[live] = false;
    await crashRollback(world);
    writeFileSync(stateOf(world).backup ?? '', 'torn');
    for (let n = 0; n < 12; n += 1) await runDeploy(world.io);
    expect(switchesTo(world, tip)).toBeLessThanOrEqual(3);
    expect(stateOf(world).failed[tip] ?? 0).toBeGreaterThan(0);
    expect(stateOf(world).phase).toBe('rolling-back');
    expect(liveSha(world)).toBe(live);
  });

  it('accepts a healthy live release in rolling-back and does not restore newer answers', { meta: { guards: ['R283.2'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, 'accept-live');
    world.health[tip] = false;
    world.health[live] = false;
    await crashRollback(world);
    writeFileSync(stateOf(world).backup ?? '', 'torn');
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(stateOf(world).phase).toBe('rolling-back');
    world.health[live] = true;
    writeNote(world.layout.dbFile, 'newer-while-healthy');
    expect(await runDeploy(world.io)).toBe(1);
    expect(stateOf(world).phase).toBe('idle');
    expect(notes(world)).toContain('newer-while-healthy');
    expect(liveSha(world)).toBe(live);
  });

  it('retries restore when the live database file is missing instead of refusing forever', { meta: { guards: ['R283.3'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, 'missing-live-db');
    world.health[tip] = false;
    world.health[live] = false;
    await crashRollback(world);
    writeFileSync(stateOf(world).backup ?? '', 'torn');
    await runDeploy(world.io);
    expect(stateOf(world).phase).toBe('rolling-back');
    await backupDatabase(world.layout.dbFile, stateOf(world).backup ?? '');
    unlinkSync(world.layout.dbFile);
    await runDeploy(world.io);
    expect(existsSync(world.layout.dbFile)).toBe(true);
    expect(world.running.live).toBe(true);
    expect(notes(world)).toEqual(['first-answer']);
  });

  it('restores a missing database even after a restore was recorded', { meta: { guards: ['R292.17'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, 'database-lost-after-restore');
    const start = world.io.startLive;
    world.health[tip] = false;
    world.io.startLive = async () => {
      if (currentOf(world) === live) throw new Error('crash:before-old-start');
      await start();
    };
    await expect(runDeploy(world.io)).rejects.toThrow('crash:before-old-start');
    expect(stateOf(world).phase).toBe('restored');
    unlinkSync(world.layout.dbFile);
    world.io.startLive = start;
    world.io.alive = () => false;
    expect(await runDeploy(world.io)).toBe(1);
    expect(aligned(world)).toBe(true);
    expect(notes(world)).toEqual(['first-answer']);
  });
});
