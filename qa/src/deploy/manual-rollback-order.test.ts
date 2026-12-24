import { chmodSync, existsSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { writeNote } from './db-fixture';
import { liveSha, makeWorld, notes, pushTip } from './harness';
import './test-timeout';

const deployed = async () => {
  const world = makeWorld();
  pushTip(world, 'v2');
  expect(await runDeploy(world.io)).toBe(0);
  writeNote(world.layout.dbFile, 'answer-after-deploy');
  return world;
};

describe('manual rollback backups before any other change', () => {
  it('leaves state, current, pause and the process untouched when the backup fails', { meta: { guards: ['R277.4'] } }, async () => {
    const world = await deployed();
    const before = readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8');
    const current = readlinkSync(world.layout.current);
    chmodSync(world.layout.backupDir, 0o555);
    expect(await dispatch('rollback', world.io)).toBe(1);
    chmodSync(world.layout.backupDir, 0o700);
    expect(readFileSync(join(world.layout.stateDir, 'state.json'), 'utf8')).toBe(before);
    expect(readlinkSync(world.layout.current)).toBe(current);
    expect(existsSync(join(world.layout.stateDir, 'paused'))).toBe(false);
    expect(world.running.live).toBe(true);
    expect(notes(world)).toContain('answer-after-deploy');
    expect(world.logs.join('\n')).toMatch(/backup/i);
  });

  it('refuses a second rollback onto the blocked release', { meta: { guards: ['R280.3'] } }, async () => {
    const world = makeWorld();
    const first = liveSha(world);
    pushTip(world, 'v2');
    expect(await runDeploy(world.io)).toBe(0);
    expect(await dispatch('rollback', world.io)).toBe(0);
    expect(liveSha(world)).toBe(first);
    expect(await dispatch('rollback', world.io)).toBe(1);
    expect(liveSha(world)).toBe(first);
    expect(world.logs.join('\n')).toMatch(/blocked|newer commit|resume/i);
  });
});
