import { describe, expect, it } from 'vitest';
import { readFileSync, rmSync, unlinkSync } from 'node:fs';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, pushTip } from './harness';
import './test-timeout';

describe('missing env and database', () => {
  it('waits for tutor.env and counts no failed attempt', async () => {
    const world = makeWorld();
    const tip = pushTip(world, 'no-env');
    unlinkSync(world.layout.envFile);
    expect(await runDeploy(world.io)).toBe(0);
    expect(world.logs.join('\n')).toContain('waiting for /etc/tutor/tutor.env');
    expect(liveSha(world)).not.toBe(tip);
    expect(JSON.parse(readFileSync(`${world.layout.stateDir}/state.json`, 'utf8')).failed[tip]).toBeUndefined();
  });

  it('treats a missing database as a first install and skips the backup', async () => {
    const world = makeWorld();
    pushTip(world, 'first-install');
    rmSync(world.layout.dbFile, { force: true });
    rmSync(`${world.layout.dbFile}-wal`, { force: true });
    rmSync(`${world.layout.dbFile}-shm`, { force: true });
    expect(await runDeploy(world.io)).toBe(0);
    expect(world.running.live).toBe(true);
  });
});
