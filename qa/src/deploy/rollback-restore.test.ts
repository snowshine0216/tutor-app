import { describe, expect, it } from 'vitest';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, notes, pushTip } from './harness';
import './test-timeout';

const crashDuringRollback = async (world: ReturnType<typeof makeWorld>) => {
  world.crashAt.point = 'during-rollback';
  await expect(runDeploy(world.io)).rejects.toThrow('crash:during-rollback');
  world.crashAt.point = null;
  world.io.alive = () => false;
  writeFileSync(join(world.layout.stateDir, 'lock'), '999999\n');
};

describe('failed restore during automatic rollback', () => {
  it('starts the old release on the unrestored database and counts the failure', { meta: { guards: ['R276.3'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, 'bad-restore');
    world.health[tip] = false;
    await crashDuringRollback(world);
    const backup = JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).backup as string;
    unlinkSync(backup);
    expect(await runDeploy(world.io)).toBe(1);
    expect(liveSha(world)).toBe(live);
    expect(world.running.live).toBe(true);
    expect(notes(world)).toEqual(['first-answer']);
    expect(world.logs.join('\n')).toMatch(/database was not restored/i);
    expect(JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).phase).toBe('idle');
    expect(JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).failed[tip]).toBe(1);
    expect(world.spawns.filter((call) => call.argv.join(' ').includes('npm ci')).length).toBe(1);
  });

  it('keeps rolling-back when the old release is also unhealthy after a failed restore', { meta: { guards: ['R276.4'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    const tip = pushTip(world, 'both-restore');
    world.health[tip] = false;
    world.health[live] = false;
    await crashDuringRollback(world);
    const backup = JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).backup as string;
    writeFileSync(backup, 'torn');
    expect(await runDeploy(world.io)).not.toBe(0);
    expect(JSON.parse(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).phase).toBe('rolling-back');
    expect(liveSha(world)).toBe(live);
  });
});
