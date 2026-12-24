import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { backupDatabase } from '../../../deploy/src/backup';
import { writeNote } from './db-fixture';
import { liveSha, makeWorld, notes, pushTip } from './harness';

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
});
