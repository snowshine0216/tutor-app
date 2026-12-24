import { chmodSync, existsSync, readFileSync, readlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { isPaused } from '../../../deploy/src/pause';
import { readState, writeState } from '../../../deploy/src/state';
import { writeNote } from './db-fixture';
import { currentOf, liveSha, makeWorld, notes, pushTip, type World } from './harness';
import './test-timeout';

const deployed = async () => {
  const world = makeWorld();
  pushTip(world, 'v2');
  expect(await runDeploy(world.io)).toBe(0);
  writeNote(world.layout.dbFile, 'answer-after-deploy');
  return world;
};

const expectRollbackRefusal = async (world: World): Promise<void> => {
  const before = readState(world.layout);
  const current = currentOf(world);
  const running = { ...world.running };
  const paused = isPaused(world.layout);
  const hasDb = existsSync(world.layout.dbFile);
  expect(await dispatch('rollback', world.io)).toBe(1);
  expect(readState(world.layout)).toEqual(before);
  expect(currentOf(world)).toBe(current);
  expect(world.running).toEqual(running);
  expect(isPaused(world.layout)).toBe(paused);
  expect(existsSync(world.layout.dbFile)).toBe(hasDb);
  expect(world.logs.at(-1)).toMatch(/wait for the next automatic run.*check status/i);
};

describe('manual rollback backups before any other change', () => {
  it('refuses manual rollback during unfinished recovery without changing anything', { meta: { guards: ['R294.1'] } }, async () => {
    const world = await deployed();
    writeState(world.layout, { ...readState(world.layout), phase: 'rolling-back' });
    await expectRollbackRefusal(world);
  });

  it('refuses manual rollback when the database is missing even in idle', { meta: { guards: ['R294.2'] } }, async () => {
    const world = await deployed();
    await world.io.stopLive();
    unlinkSync(world.layout.dbFile);
    await expectRollbackRefusal(world);
  });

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
