import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, pushTip } from './harness';
import './test-timeout';

describe('pause means hands off', () => {
  it('does nothing at all when paused and no switch is in progress', async () => {
    const world = makeWorld();
    world.running.live = false;
    expect(await dispatch('pause', world.io)).toBe(0);
    expect(await runDeploy(world.io)).toBe(0);
    expect(world.running.live).toBe(false);
    expect(existsSync(join(world.layout.stateDir, 'paused'))).toBe(true);
  });

  it('keeps pause in its own file so a running deploy cannot overwrite it', async () => {
    const world = makeWorld();
    await dispatch('pause', world.io);
    const state = JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8'));
    expect(existsSync(join(world.layout.stateDir, 'paused'))).toBe(true);
    expect(state.paused).not.toBe(true);
  });

  it('refuses pause, resume and rollback when the lock is held', async () => {
    const world = makeWorld();
    writeFileSync(join(world.layout.stateDir, 'lock'), '7\n');
    world.io.alive = (pid) => pid === 7;
    expect(await dispatch('pause', world.io)).not.toBe(0);
    expect(await dispatch('resume', world.io)).not.toBe(0);
    expect(await dispatch('rollback', world.io)).not.toBe(0);
  });

  it('clears failed counts on resume so a fixed cause can be retried', async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'retry');
    world.health[tip] = false;
    await runDeploy(world.io);
    await dispatch('pause', world.io);
    await dispatch('resume', world.io);
    const failed = JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).failed;
    expect(failed[tip] ?? 0).toBe(0);
  });

  it('prints phase, failed commits and the last backup', async () => {
    const world = makeWorld();
    expect(await dispatch('status', world.io)).toBe(0);
    const text = world.logs.join('\n');
    expect(text).toMatch(/phase /);
    expect(text).toMatch(/failed /);
    expect(text).toMatch(/backup /);
    expect(liveSha(world)).toBeTruthy();
  });
});
