import { describe, expect, it } from 'vitest';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { liveSha, makeWorld, notes, pushTip } from './harness';
import { writeNote } from './db-fixture';
import './test-timeout';

describe('manual rollback', () => {
  it('returns to the previous release, pauses deploys, and never restores the database', async () => {
    const world = makeWorld();
    const first = liveSha(world);
    pushTip(world, 'second');
    expect(await runDeploy(world.io)).toBe(0);
    writeNote(world.layout.dbFile, 'newer-answer');
    expect(await dispatch('rollback', world.io)).toBe(0);
    expect(liveSha(world)).toBe(first);
    expect(notes(world)).toEqual(['first-answer', 'newer-answer']);
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(first);
  });
  it('exits non-zero when the previous release is unhealthy', async () => {
    const world = makeWorld();
    const first = liveSha(world);
    pushTip(world, 'second');
    expect(await runDeploy(world.io)).toBe(0);
    world.health[first] = false;
    expect(await dispatch('rollback', world.io)).not.toBe(0);
    expect(world.logs.join('\n')).toMatch(/unhealthy|rollback/i);
    expect(notes(world)).toEqual(['first-answer']);
  });
});
