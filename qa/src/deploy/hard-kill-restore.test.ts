import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, it } from 'vitest';
import { runDeploy } from '../../../deploy/src/run';
import { readState } from '../../../deploy/src/state';
import { readNotes, writeNote } from './db-fixture';
import { aligned, makeWorld, notes, pushTip, rebootApp, type World } from './harness';
import './test-timeout';

const killBetweenRenames = (world: World, tip: string) => {
  const { dbFile, dataDir } = world.layout;
  const aside = join(dataDir, `failed-${tip}`);
  const backup = readState(world.layout).backup;
  const restore = new URL('../../../deploy/src/restore.ts', import.meta.url);
  const script = `import { restoreDatabase } from ${JSON.stringify(restore.href)};
    restoreDatabase(...process.argv.slice(1), () => process.kill(process.pid, 'SIGKILL'));`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, dbFile, backup!, aside], { encoding: 'utf8', timeout: 5_000 });
  expect(child.signal, child.stderr).toBe('SIGKILL');
  expect(existsSync(dbFile)).toBe(false);
  expect(existsSync(`${dbFile}.restore`)).toBe(true);
  expect(readNotes(join(aside, basename(dbFile)))).toEqual(['first-answer', 'candidate-answer']);
};

const reachRestore = async (world: World, tip: string): Promise<void> => {
  world.health[tip] = false;
  world.crashAt.point = 'during-rollback';
  await expect(runDeploy(world.io)).rejects.toThrow('crash:during-rollback');
  world.crashAt.point = null;
  world.io.alive = () => false;
  writeNote(world.layout.dbFile, 'candidate-answer');
  await world.io.stopLive();
};

it('recovers rows after SIGKILL between restore renames with or without a reboot', { meta: { guards: ['R294.9'] } }, async () => {
  for (const reboot of [false, true]) {
    const world = makeWorld();
    try {
      const tip = pushTip(world, 'interrupted-restore');
      await reachRestore(world, tip);
      killBetweenRenames(world, tip);
      if (reboot) {
        await rebootApp(world.io, true);
        expect(world.running.sha).toBe(tip);
        writeNote(world.layout.dbFile, 'written-after-reboot');
      }
      expect(await runDeploy(world.io)).toBe(1);
      expect(aligned(world)).toBe(true);
      expect(notes(world)).toEqual(['first-answer']);
      expect(readState(world.layout).phase).toBe('idle');
    } finally { rmSync(world.root, { recursive: true, force: true }); }
  }
});
