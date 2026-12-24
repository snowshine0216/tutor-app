import { describe, expect, it } from 'vitest';
import { chmodSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { restoreFromBackup } from '../../../deploy/src/restore-cli';
import { backupDatabase } from '../../../deploy/src/backup';
import { writeNote } from './db-fixture';

describe('restore-cli lock order and restart after a failed restore', () => {
  it('takes the lock before reading pause or phase', { meta: { guards: ['R286.1'] } }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-lock-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'kept');
    await backupDatabase(live, backup);
    await expect(restoreFromBackup({
      backup, database: live, service: 'tutor.service', paused: false, phase: 'switching',
      lock: () => false, unlock: () => undefined,
      stop: async () => undefined, start: async () => undefined, inactive: async () => true,
    })).rejects.toThrow(/running|lock/i);
    const src = readFileSync(new URL('../../../deploy/src/restore-cli.ts', import.meta.url), 'utf8');
    expect(src.indexOf('acquireLock')).toBeGreaterThan(-1);
    expect(src.indexOf('acquireLock')).toBeLessThan(src.indexOf('rebuildBrokenState'));
  });

  it('starts the service again when restore fails after the stop and a database file exists', { meta: { guards: ['R286.2'] } }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-restart-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'kept');
    await backupDatabase(live, backup);
    const seen = { start: 0 };
    await expect(restoreFromBackup({
      backup, database: live, service: 'tutor.service', paused: true, phase: 'idle',
      lock: () => true, unlock: () => undefined,
      stop: async () => { chmodSync(dir, 0o555); },
      start: async () => { seen.start += 1; },
      inactive: async () => true,
    })).rejects.toThrow();
    chmodSync(dir, 0o755);
    expect(seen.start).toBe(1);
  });
});
