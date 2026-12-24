import { describe, expect, it } from 'vitest';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, notes, pushTip } from './harness';
import './test-timeout';

const POINTS = ['after-lock', 'after-fetch', 'after-export', 'after-build', 'after-preflight', 'after-stop', 'after-backup', 'after-current', 'after-start', 'during-rollback'] as const;

describe('deploy interruption recovery', () => {
  it('retries a candidate interrupted before its first start without restoring the database', { meta: { guards: ['R292.15'] } }, async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'interrupted-before-start');
    world.crashAt.point = 'after-current';
    await expect(runDeploy(world.io)).rejects.toThrow('crash:after-current');
    world.crashAt.point = null;
    world.io.alive = () => false;
    const code = await runDeploy(world.io);
    expect(existsSync(join(world.layout.dataDir, `failed-${tip}`))).toBe(false);
    expect(code).toBe(0);
    expect(liveSha(world)).toBe(tip);
  });

  it('restarts the old release without restoring if a switch errors before candidate start', { meta: { guards: ['R292.16'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, 'error-before-start');
    world.io.interrupt = (point) => {
      if (point === 'after-current') throw new Error('could not continue the switch');
    };
    expect(await runDeploy(world.io)).toBe(1);
    expect(existsSync(join(world.layout.dataDir, `failed-${tip}`))).toBe(false);
    expect(world.running.sha).toBe(live);
    expect(notes(world)).toEqual(['first-answer']);
  });

  it.each(POINTS)('recovers after a crash at %s and never leaves the app stopped', async (point) => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, `crash-${point}`);
    if (point === 'during-rollback') world.health[tip] = false;
    world.crashAt.point = point;
    await expect(runDeploy(world.io)).rejects.toThrow(`crash:${point}`);
    world.crashAt.point = null;
    world.io.alive = () => false;
    writeFileSync(join(world.layout.stateDir, 'lock'), '999999\n');
    expect(await runDeploy(world.io)).toBe(point === 'during-rollback' ? 1 : 0);
    expect(world.running.live).toBe(true);
    expect(notes(world)).toEqual(['first-answer']);
    expect([live, tip]).toContain(liveSha(world));
  });
});
