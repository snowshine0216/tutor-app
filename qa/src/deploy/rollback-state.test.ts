import { describe, expect, it } from 'vitest';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, pushTip } from './harness';
import './test-timeout';

describe('manual rollback state', () => {
  it('does not redeploy the rolled-back tip after resume until a newer commit exists', async () => {
    const world = makeWorld();
    const first = liveSha(world);
    const bad = pushTip(world, 'bad-tip');
    expect(await runDeploy(world.io)).toBe(0);
    expect(await dispatch('rollback', world.io)).toBe(0);
    expect(await dispatch('resume', world.io)).toBe(0);
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(first);
    const newer = pushTip(world, 'fixed-tip');
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(newer);
    expect(newer).not.toBe(bad);
  });
});
