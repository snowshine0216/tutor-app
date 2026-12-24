import { describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { setPauseFile } from '../../../deploy/src/pause';
import { runDeploy } from '../../../deploy/src/run';
import { aligned, rebootApp } from './harness';
import { matrixWorld, runHealthyFallbackCase } from './matrix-harness';
import { runAutoMatrix, runManualMatrix } from './matrix-workers';
import './test-timeout';

describe('automatic switch interrupt matrix', () => {
  it('stops the candidate started by a reboot before pointing current back', { meta: { guards: ['R294.8'] } }, async () => {
    const world = matrixWorld();
    try {
      world.crashAt.point = 'after-current';
      await expect(runDeploy(world.io)).rejects.toThrow('crash:after-current');
      world.crashAt.point = null;
      world.io.alive = () => false;
      await rebootApp(world.io, true);
      expect(world.running.sha).not.toBeNull();
      expect(aligned(world)).toBe(false);
      setPauseFile(world.layout, true);
      expect(await runDeploy(world.io)).toBe(0);
      expect(aligned(world)).toBe(true);
    } finally { rmSync(world.root, { recursive: true, force: true }); }
  });

  it('recovers every interrupt, health and extra-failure combination without losing healthy notes', { meta: { guards: ['R289.1', 'R292.4'] }, timeout: 60_000 }, async () => {
    await expect(runAutoMatrix()).resolves.toBeUndefined();
  });

  it('keeps a note served by the recovered old release while a restore is due', { meta: { guards: ['R292.11'] } }, async () => {
    await expect(runHealthyFallbackCase()).resolves.toBeUndefined();
  });
});

describe('manual rollback interrupt matrix', () => {
  it('recovers every manual rollback interrupt for a healthy or unhealthy previous release', { meta: { guards: ['R289.2'] }, timeout: 60_000 }, async () => {
    await expect(runManualMatrix()).resolves.toBeUndefined();
  });
});
