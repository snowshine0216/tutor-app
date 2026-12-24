import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, notes, pushTip } from './harness';

const POINTS = ['after-lock', 'after-fetch', 'after-export', 'after-build', 'after-preflight', 'after-stop', 'after-backup', 'after-current', 'after-start', 'during-rollback'] as const;

describe('deploy interruption recovery', () => {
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
