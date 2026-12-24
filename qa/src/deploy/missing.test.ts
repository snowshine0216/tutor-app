import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runDeploy } from '../../../deploy/src/run';
import { emptyState, writeState } from '../../../deploy/src/state';
import { pointCurrent } from '../../../deploy/src/release';
import { restoreFromBackup } from '../../../deploy/src/restore-cli';
import { checkIntegrity } from '../../../deploy/src/backup';
import { writeNote } from './db-fixture';
import { liveSha, makeWorld, pushTip, type World } from './harness';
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
    await world.io.stopLive();
    writeState(world.layout, emptyState());
    pointCurrent(world.layout, null);
    pushTip(world, 'first-install');
    rmSync(world.layout.dbFile, { force: true });
    rmSync(`${world.layout.dbFile}-wal`, { force: true });
    rmSync(`${world.layout.dbFile}-shm`, { force: true });
    expect(await runDeploy(world.io)).toBe(0);
    expect(world.running.live).toBe(true);
  });

  it('refuses every idle run with missing history and points to SOP 12', { meta: { guards: ['R295.3'] } }, async () => {
    const world = makeWorld();
    await world.io.stopLive();
    unlinkSync(world.layout.dbFile);
    expect(await runDeploy(world.io)).toBe(1);
    expect(await runDeploy(world.io)).toBe(1);
    expect(world.running.live).toBe(false);
    expect(existsSync(world.layout.dbFile)).toBe(false);
    expect(world.logs).toEqual([expect.stringMatching(/restore.*SOP 12/i), expect.stringMatching(/restore.*SOP 12/i)]);
  });
});

const checkBootWiring = (): string => {
  const unit = readFileSync(new URL('../../../deploy/systemd/tutor.service', import.meta.url), 'utf8');
  expect(unit).toMatch(/^ExecCondition=.*\/check-live-db\.ts /m);
  return fileURLToPath(new URL('../../../deploy/src/check-live-db.ts', import.meta.url));
};

const restoreThenBoot = async (world: World, boot: () => ReturnType<typeof spawnSync>): Promise<void> => {
  const backup = `${world.root}/checked.sqlite`;
  writeNote(backup, 'recovered');
  await restoreFromBackup({
    backup, database: world.layout.dbFile, service: 'tutor.service', paused: true,
    inactive: async () => true, stop: async () => undefined, start: async () => { expect(boot().status).toBe(0); },
  });
};

it('checks history at boot, permits first install and starts again after restore', { meta: { guards: ['R295.9'] } }, async () => {
  const entry = checkBootWiring();
  const world = makeWorld();
  const boot = () => spawnSync(process.execPath, [entry, world.layout.stateDir, world.layout.dbFile], { encoding: 'utf8', timeout: 5_000 });
  try {
    unlinkSync(world.layout.dbFile);
    expect(boot().status).toBe(255);
    writeState(world.layout, emptyState());
    expect(boot().status).toBe(0);
    expect(checkIntegrity(world.layout.dbFile)).toBe(true);
    unlinkSync(world.layout.dbFile);
    expect(boot().status).toBe(255);
    expect(existsSync(world.layout.dbFile)).toBe(false);
    await restoreThenBoot(world, boot);
  } finally { rmSync(world.root, { recursive: true, force: true }); }
});
