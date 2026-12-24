import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { isPaused, setPauseFile } from '../../../deploy/src/pause';
import { pointCurrent } from '../../../deploy/src/release';
import { lockPath, readState, writeState } from '../../../deploy/src/state';
import { writeNote } from './db-fixture';
import { currentOf, makeWorld, notes, type World } from './harness';
import './test-timeout';

const cli = fileURLToPath(new URL('../../../deploy/src/restore-cli.ts', import.meta.url));
const backupOf = (world: World) => join(world.root, 'checked.sqlite');
const logOf = (world: World) => join(world.root, 'systemctl.log');

const attempt = (world: World, service: string, database = world.layout.dbFile, loseBackup = false) =>
  spawnSync(process.execPath, [cli, backupOf(world), database, service], {
    cwd: world.root, encoding: 'utf8', timeout: 5_000,
    env: {
      PATH: world.root, TUTOR_DEPLOY_STATE: world.layout.stateDir, TUTOR_CURRENT: world.layout.current,
      TUTOR_DATA_DIR: world.layout.dataDir, SYSTEMCTL_LOG: logOf(world),
      DROP_BACKUP_ON_STOP: loseBackup ? backupOf(world) : '',
    },
  });

const withRestoreWorld = async (test: (world: World) => void): Promise<void> => {
  const world = makeWorld();
  try {
    writeNote(backupOf(world), 'restored-answer');
    writeFileSync(join(world.root, 'systemctl'), `#!/bin/bash
printf '%s\\n' "$*" >> "$SYSTEMCTL_LOG"
if [[ "$1" == stop && -n "$DROP_BACKUP_ON_STOP" ]]; then /bin/rm -f "$DROP_BACKUP_ON_STOP"; fi
if [[ "$1" == is-active ]]; then echo inactive; exit 3; fi
`, { mode: 0o700 });
    test(world);
  } finally { rmSync(world.root, { recursive: true, force: true }); }
};

const stuck = (world: World) => {
  const candidate = 'bad-release';
  mkdirSync(join(world.layout.releases, candidate));
  pointCurrent(world.layout, candidate);
  setPauseFile(world.layout, true);
  const state = { ...readState(world.layout), phase: 'rolling-back' as const, candidate, failed: { [candidate]: 2 } };
  writeState(world.layout, state);
  return state;
};

it('refuses the tutor alias before touching a service or database', { meta: { guards: ['R294.5'] } }, async () => {
  await withRestoreWorld((world) => {
    const result = attempt(world, 'tutor');
    expect(result.stderr).toMatch(/use tutor\.service or phoenix\.service/i);
    expect(result.status).toBe(1);
    expect(existsSync(logOf(world))).toBe(false);
    expect(notes(world)).toEqual(['first-answer']);
  });
});

it('refuses restore destinations outside the service database path', { meta: { guards: ['R294.6'] } }, async () => {
  await withRestoreWorld((world) => {
    for (const service of ['tutor.service', 'phoenix.service']) {
      const other = join(world.root, 'other.sqlite');
      const result = attempt(world, service, other);
      expect(result.stderr).toMatch(/configured database path/i);
      expect(result.status).toBe(1);
      expect(existsSync(other)).toBe(false);
    }
    expect(existsSync(logOf(world))).toBe(false);
  });
});

it('restores a paused Tutor stuck rolling back and clears the candidate without resetting failures', { meta: { guards: ['R294.10'] } }, async () => {
  await withRestoreWorld((world) => {
    const before = stuck(world);
    const result = attempt(world, 'tutor.service');
    expect(result.status, result.stderr).toBe(0);
    expect(currentOf(world)).toBe(before.live);
    expect(notes(world)).toEqual(['restored-answer']);
    expect(readState(world.layout)).toEqual({ ...before, phase: 'idle', candidate: null });
    expect(readFileSync(logOf(world), 'utf8')).toContain('start tutor.service\n');
    expect(isPaused(world.layout)).toBe(true);
    expect(existsSync(lockPath(world.layout))).toBe(false);
  });
});

it('keeps the pending phase and candidate after a failed operator restore', { meta: { guards: ['R294.11'] } }, async () => {
  await withRestoreWorld((world) => {
    const before = stuck(world);
    const result = attempt(world, 'tutor.service', world.layout.dbFile, true);
    expect(result.status).toBe(1);
    expect(readFileSync(logOf(world), 'utf8')).toContain('stop tutor.service\n');
    expect(readState(world.layout)).toEqual(before);
    expect(currentOf(world)).toBe(before.candidate);
    expect(notes(world)).toEqual(['first-answer']);
    expect(existsSync(lockPath(world.layout))).toBe(false);
  });
});
