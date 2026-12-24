import { describe, expect, it } from 'vitest';
import { runDeploy } from '../../../deploy/src/run';
import { makeWorld, pushTip } from './harness';
import './test-timeout';

describe('failed deploy exit code', () => {
  it('returns 1 when a deploy rolls back cleanly so systemd marks it failed', async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'rollback-exit');
    world.health[tip] = false;
    expect(await runDeploy(world.io)).toBe(1);
    expect(world.running.live).toBe(true);
  });
});
