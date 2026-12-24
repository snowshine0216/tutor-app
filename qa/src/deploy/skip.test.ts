import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { rewriteMain } from './git-fixture';
import { liveSha, makeWorld, notes, pushTip } from './harness';
import './test-timeout';

describe('deploy skips', () => {
  it('exits quietly when paused, then deploys after resume', async () => {
    const world = makeWorld();
    pushTip(world, 'paused-tip');
    const pausedLive = liveSha(world);
    expect(await dispatch('pause', world.io)).toBe(0);
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(pausedLive);
    expect(await dispatch('resume', world.io)).toBe(0);
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).not.toBe(pausedLive);
  });
  it('exits quietly when another live run holds the lock', async () => {
    const world = makeWorld();
    pushTip(world, 'locked');
    writeFileSync(join(world.layout.stateDir, 'lock'), '7\n');
    world.io.alive = (pid) => pid === 7;
    const before = liveSha(world);
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(before);
  });
  it('refuses a tip that does not descend from the live commit', async () => {
    const world = makeWorld();
    rewriteMain(world.work);
    const before = liveSha(world);
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(liveSha(world)).toBe(before);
    expect(notes(world)).toEqual(['first-answer']);
  });
  it('does nothing after the same tip has failed 3 times', async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'bad');
    world.health[tip] = false;
    expect(await runDeploy(world.io)).toBe(1);
    expect(await runDeploy(world.io)).toBe(1);
    expect(await runDeploy(world.io)).toBe(1);
    const builds = world.spawns.filter((s) => s.argv.join(' ').includes('npm ci')).length;
    expect(await runDeploy(world.io)).toBe(0);
    expect(world.spawns.filter((s) => s.argv.join(' ').includes('npm ci')).length).toBe(builds);
  });
});
