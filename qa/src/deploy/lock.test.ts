import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, pushTip } from './harness';
import './test-timeout';

describe('deploy lock', () => {
  it('takes over a stale lock left by a crashed run', async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'after-crash');
    writeFileSync(join(world.layout.stateDir, 'lock'), '999999\n');
    world.io.alive = () => false;
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(tip);
    expect(world.running.live).toBe(true);
  });
});
