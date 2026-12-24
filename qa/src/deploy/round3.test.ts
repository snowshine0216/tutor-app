import { chmodSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { writeNote } from './db-fixture';
import { makeWorld, notes, pushTip } from './harness';
import './test-timeout';

const deployV2 = async () => {
  const world = makeWorld();
  pushTip(world, 'v2');
  expect(await runDeploy(world.io)).toBe(0);
  writeNote(world.layout.dbFile, 'answer-after-deploy');
  return world;
};

describe('manual rollback never restores a database', () => {
  it('keeps answers written after deploy when the rollback backup cannot be written', async () => {
    const world = await deployV2();
    chmodSync(world.layout.backupDir, 0o555);
    await dispatch('rollback', world.io).catch(() => undefined);
    chmodSync(world.layout.backupDir, 0o700);
    world.io.alive = () => false;
    await runDeploy(world.io);
    expect(notes(world)).toContain('answer-after-deploy');
  });
});

describe('manual rollback crash recovery', () => {
  it.each(['rollback-phase', 'rollback-backup', 'rollback-stop', 'rollback-current', 'rollback-state', 'rollback-start'] as const)(
    'keeps newer answers after a crash at %s',
    async (point) => {
      const world = await deployV2();
      world.crashAt.point = point;
      await expect(dispatch('rollback', world.io)).rejects.toThrow(`crash:${point}`);
      world.crashAt.point = null;
      world.io.alive = () => false;
      writeFileSync(join(world.layout.stateDir, 'lock'), '999999\n');
      await runDeploy(world.io);
      expect(notes(world)).toContain('answer-after-deploy');
    },
  );
});

it('only automatic rollback of a started candidate and restore-cli restore a database', () => {
  const dir = new URL('../../../deploy/src/', import.meta.url);
  const callers = readdirSync(dir).filter((name) => name.endsWith('.ts') && name !== 'restore.ts')
    .filter((name) => /restoreDatabase\(/.test(readFileSync(new URL(name, dir), 'utf8')));
  expect(callers.sort()).toEqual(['restore-cli.ts', 'switch.ts']);
  expect(readFileSync(new URL('recover.ts', dir), 'utf8')).toMatch(/tryRestore/);
  expect(readFileSync(new URL('recover.ts', dir), 'utf8')).toMatch(/manual-rollback/);
  expect(readFileSync(new URL('commands.ts', dir), 'utf8')).not.toMatch(/restoreDatabase/);
});
