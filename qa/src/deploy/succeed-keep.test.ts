import { describe, expect, it } from 'vitest';
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { writeNote } from './db-fixture';
import { currentOf, liveSha, makeWorld, notes, pushTip } from './harness';
import './test-timeout';

describe('a healthy new release is never rolled back', () => {
  it('logs a prune error and keeps answers written after the healthy switch', { meta: { guards: ['R284.1'] } }, async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'prune-throws');
    world.health[tip] = true;
    ['old-a', 'old-b', 'old-c', 'old-d', 'old-e'].forEach((name) => mkdirSync(join(world.layout.releases, name)));
    const healthy = world.io.liveHealthy;
    world.io.liveHealthy = async () => {
      const ok = await healthy();
      if (ok && currentOf(world) === tip) { writeNote(world.layout.dbFile, 'after-healthy'); chmodSync(world.layout.releases, 0o555); }
      return ok;
    };
    await runDeploy(world.io);
    chmodSync(world.layout.releases, 0o755);
    expect(currentOf(world)).toBe(tip);
    expect(notes(world)).toContain('after-healthy');
  });

  it('leaves phase switching when the idle state write fails, then finishes without restoring', { meta: { guards: ['R284.2'] } }, async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'state-write-fails');
    world.health[tip] = true; const healthy = world.io.liveHealthy;
    world.io.liveHealthy = async () => {
      const ok = await healthy();
      if (ok && currentOf(world) === tip) {
        writeNote(world.layout.dbFile, 'while-healthy');
        mkdirSync(join(world.layout.stateDir, 'state.json.tmp'));
      }
      return ok;
    };
    await runDeploy(world.io);
    expect(currentOf(world)).toBe(tip);
    world.io.liveHealthy = healthy; world.io.alive = () => false;
    rmSync(join(world.layout.stateDir, 'state.json.tmp'), { recursive: true, force: true });
    await runDeploy(world.io);
    expect([liveSha(world), notes(world).includes('while-healthy')]).toEqual([tip, true]);
  });
});
