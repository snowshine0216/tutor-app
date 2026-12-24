import { describe, expect, it } from 'vitest';
import { mkdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { writeNote } from './db-fixture';
import { aligned, liveSha, makeWorld, pushTip, runningSha } from './harness';
import './test-timeout';

const POINTS = ['after-lock', 'after-fetch', 'after-export', 'after-build', 'after-preflight', 'after-stop', 'after-backup', 'after-current', 'after-start', 'during-rollback'] as const;
const ROLLBACK = ['rollback-phase', 'rollback-backup', 'rollback-stop', 'rollback-current', 'rollback-state', 'rollback-start'] as const;

const recoverCrash = async (world: ReturnType<typeof makeWorld>) => {
  world.crashAt.point = null;
  world.io.alive = () => false;
  writeFileSync(join(world.layout.stateDir, 'lock'), '999999\n');
  await runDeploy(world.io);
  expect(aligned(world)).toBe(true);
  await runDeploy(world.io);
  expect(aligned(world)).toBe(true);
};

describe('running release follows systemd start semantics', () => {
  it('keeps the process that current named at start, even if current later moves', { meta: { guards: ['R277.1'] } }, async () => {
    const world = makeWorld();
    const first = liveSha(world);
    await world.io.stopLive();
    const tip = pushTip(world, 'next-release');
    world.health[tip] = true;
    await world.io.startLive();
    expect(runningSha(world)).toBe(first);
    mkdirSync(join(world.layout.releases, tip), { recursive: true });
    unlinkSync(world.layout.current);
    symlinkSync(join(world.layout.releases, tip), world.layout.current);
    await world.io.startLive();
    expect(runningSha(world)).toBe(first);
  });

  it.each(POINTS)('after a crash at %s, running release = current = state.live', { meta: { guards: ['R277.2'], cases: [
    'running release follows systemd start semantics after a crash at after-lock, running release = current = state.live',
    'running release follows systemd start semantics after a crash at after-fetch, running release = current = state.live',
    'running release follows systemd start semantics after a crash at after-export, running release = current = state.live',
    'running release follows systemd start semantics after a crash at after-build, running release = current = state.live',
    'running release follows systemd start semantics after a crash at after-preflight, running release = current = state.live',
    'running release follows systemd start semantics after a crash at after-stop, running release = current = state.live',
    'running release follows systemd start semantics after a crash at after-backup, running release = current = state.live',
    'running release follows systemd start semantics after a crash at after-current, running release = current = state.live',
    'running release follows systemd start semantics after a crash at after-start, running release = current = state.live',
    'running release follows systemd start semantics after a crash at during-rollback, running release = current = state.live',
  ] } }, async (point) => {
    const world = makeWorld();
    const tip = pushTip(world, `align-${point}`);
    if (point === 'during-rollback') world.health[tip] = false;
    world.crashAt.point = point;
    await expect(runDeploy(world.io)).rejects.toThrow(`crash:${point}`);
    await recoverCrash(world);
  });
});

describe('manual rollback running release', () => {
  it.each(ROLLBACK)('after a manual rollback crash at %s, running release = current = state.live', { meta: { guards: ['R277.3'], cases: [
    'manual rollback running release after a manual rollback crash at rollback-phase, running release = current = state.live',
    'manual rollback running release after a manual rollback crash at rollback-backup, running release = current = state.live',
    'manual rollback running release after a manual rollback crash at rollback-stop, running release = current = state.live',
    'manual rollback running release after a manual rollback crash at rollback-current, running release = current = state.live',
    'manual rollback running release after a manual rollback crash at rollback-state, running release = current = state.live',
    'manual rollback running release after a manual rollback crash at rollback-start, running release = current = state.live',
  ] } }, async (point) => {
    const world = makeWorld();
    pushTip(world, 'v2');
    expect(await runDeploy(world.io)).toBe(0);
    writeNote(world.layout.dbFile, 'answer-after-deploy');
    world.crashAt.point = point;
    await expect(dispatch('rollback', world.io)).rejects.toThrow(`crash:${point}`);
    await recoverCrash(world);
  });
});
