import { describe, expect, it } from 'vitest';
import { readlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, notes, pushTip } from './harness';
import './test-timeout';

const oldRelease = (world: ReturnType<typeof makeWorld>) => liveSha(world);

describe('deploy failures leave the old release running', () => {
  it('leaves the app untouched when fetch fails', async () => {
    const world = makeWorld();
    const live = oldRelease(world);
    world.io.upstream = join(world.root, 'missing.git');
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(liveSha(world)).toBe(live);
    expect(world.running.live).toBe(true);
    expect(notes(world)).toEqual(['first-answer']);
  });
  it('leaves the app untouched when the build fails', async () => {
    const world = makeWorld();
    const live = oldRelease(world);
    pushTip(world, 'build-fail');
    world.io.run = async (call) => call.argv.join(' ').includes('npm ci') ? { status: 1, stdout: '', stderr: 'build failed' } : { status: 0, stdout: '', stderr: '' };
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(liveSha(world)).toBe(live);
    expect(world.running.live).toBe(true);
  });
  it('leaves the app untouched when preflight fails', async () => {
    const world = makeWorld();
    const live = oldRelease(world);
    pushTip(world, 'preflight-fail');
    world.io.preflightOk = async () => false;
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(readlinkSync(world.layout.current)).toBe(join(world.layout.releases, live));
    expect(world.running.live).toBe(true);
    expect(notes(world)).toEqual(['first-answer']);
  });
  it('rolls back when the new release is unhealthy and keeps the database', async () => {
    const world = makeWorld();
    const live = oldRelease(world);
    const tip = pushTip(world, 'unhealthy');
    world.health[tip] = false;
    expect(await runDeploy(world.io)).toBe(1);
    expect(liveSha(world)).toBe(live);
    expect(world.running.live).toBe(true);
    expect(notes(world)).toEqual(['first-answer']);
  });
  it('starts the old release again when the pre-switch backup fails', async () => {
    const world = makeWorld();
    const live = oldRelease(world);
    pushTip(world, 'backup-fail');
    world.layout.backupDir = join(world.root, 'not-a-dir');
    writeFileSync(world.layout.backupDir, 'blocked');
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(world.running.live).toBe(true);
    expect(liveSha(world)).toBe(live);
    expect(notes(world)).toEqual(['first-answer']);
  });
  it('exits non-zero with a clear message when rollback is also unhealthy', async () => {
    const world = makeWorld();
    const live = oldRelease(world);
    const tip = pushTip(world, 'both-bad');
    world.health[tip] = false;
    world.health[live] = false;
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(world.logs.join('\n')).toMatch(/unhealthy|rollback/i);
    expect(notes(world)).toEqual(['first-answer']);
  });
});
