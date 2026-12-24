import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDeploy } from '../../../deploy/src/run';
import { writeNote } from './db-fixture';
import { makeWorld, notes, pushTip } from './harness';
import './test-timeout';

const crashThenWrite = async (point: string) => {
  const world = makeWorld();
  pushTip(world, `keep-${point}`);
  world.crashAt.point = point;
  await expect(runDeploy(world.io)).rejects.toThrow(`crash:${point}`);
  writeNote(world.layout.dbFile, `after-${point}`);
  world.crashAt.point = null;
  world.io.alive = () => false;
  writeFileSync(join(world.layout.stateDir, 'lock'), '999999\n');
  await runDeploy(world.io);
  return notes(world);
};

describe('recovery decides before restoring', () => {
  it('keeps answers written after a crash at after-stop', async () => {
    expect(await crashThenWrite('after-stop')).toContain('after-after-stop');
  });
  it('keeps answers written after a crash at after-backup', async () => {
    expect(await crashThenWrite('after-backup')).toContain('after-after-backup');
  });
});
