import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { restoreFromBackup } from '../../../deploy/src/restore-cli';
import { backupDatabase } from '../../../deploy/src/backup';
import { writeAtomic } from '../../../deploy/src/files';
import { deployerAlive } from '../../../deploy/src/lock';
import { dispatch } from '../../../deploy/src/commands';
import { runDeploy } from '../../../deploy/src/run';
import { writeNote } from './db-fixture';
import { liveSha, makeWorld, pushTip } from './harness';
import './test-timeout';

describe('state, lock and restore-cli hold the deploy lock', () => {
  it('treats a live restore-cli process as the lock holder', { meta: { guards: ['R280.5'] } }, () => {
    expect(deployerAlive(1, () => '/opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts a b tutor.service')).toBe(true);
    expect(deployerAlive(1, () => 'nginx: worker')).toBe(false);
  });

  it('refuses tutor restore unless the deploy phase is idle', { meta: { guards: ['R280.4'] } }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-phase-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'kept');
    await backupDatabase(live, backup);
    await expect(restoreFromBackup({
      backup, database: live, service: 'tutor.service', paused: true, phase: 'switching',
      stop: async () => undefined, start: async () => undefined, inactive: async () => true,
      lock: () => true, unlock: () => undefined,
    })).rejects.toThrow(/idle|phase/i);
  });

  it('says recovery is pending when pause is used during an unfinished phase', { meta: { guards: ['R280.6'] } }, async () => {
    const world = makeWorld();
    writeFileSync(join(world.layout.stateDir, 'state.json'), `${JSON.stringify({ live: liveSha(world), previous: null, failed: {}, paused: false, phase: 'switching', candidate: liveSha(world), backup: null, blocked: null })}\n`);
    expect(await dispatch('pause', world.io)).toBe(0);
    expect(world.logs.join('\n')).toMatch(/recovery is pending/i);
  });

  it('rebuilds a truncated state from current, pauses deploys, and keeps the broken file', { meta: { guards: ['R281.2'] } }, async () => {
    const world = makeWorld();
    const live = liveSha(world);
    pushTip(world, 'after-broken');
    writeFileSync(join(world.layout.stateDir, 'state.json'), '{');
    expect(await runDeploy(world.io)).toBe(0);
    expect(liveSha(world)).toBe(live);
    expect(readdirSync(world.layout.stateDir).some((name) => name.startsWith('state.json.broken'))).toBe(true);
    expect(existsSync(join(world.layout.stateDir, 'paused'))).toBe(true);
  });

  it('fsyncs an atomic write so a torn state cannot replace the last good file', { meta: { guards: ['R281.1'] } }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-atomic-'));
    const path = join(dir, 'state.json');
    writeAtomic(path, '{"ok":true}\n');
    expect(readFileSync(path, 'utf8')).toBe('{"ok":true}\n');
    const src = readFileSync(new URL('../../../deploy/src/files.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/fsync/);
  });
});
