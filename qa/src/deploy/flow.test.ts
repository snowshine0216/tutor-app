import { describe, expect, it } from 'vitest';
import { existsSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, notes, pushTip, tipOf } from './harness';
import './test-timeout';

describe('deploy flow', () => {
  it('deploys a new commit once and leaves the live database rows in place', async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'next');
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(tip);
    expect(readlinkSync(world.layout.current)).toBe(join(world.layout.releases, tip));
    expect(notes(world)).toEqual(['first-answer']);
    expect(world.running.live).toBe(true);
    expect(existsSync(join(world.layout.releases, tip))).toBe(true);
  });
  it('does nothing when the tip is already live', async () => {
    const world = makeWorld();
    const live = liveSha(world);
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(live);
    expect(tipOf(world)).toBe(live);
  });
});
