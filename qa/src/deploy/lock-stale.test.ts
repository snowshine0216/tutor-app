import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, pushTip } from './harness';
import { deployerAlive } from '../../../deploy/src/lock';
import './test-timeout';

describe('deploy lock identity', () => {
  it('takes over an empty lock file left by a crash before the pid was written', async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'empty-lock');
    writeFileSync(join(world.layout.stateDir, 'lock'), '');
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(tip);
  });

  it('treats a reused pid that is not this deployer as stale', () => {
    expect(deployerAlive(1, () => 'nginx: worker')).toBe(false);
    expect(deployerAlive(1, () => '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts run')).toBe(true);
  });
});
