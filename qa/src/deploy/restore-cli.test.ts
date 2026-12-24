import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { restoreFromBackup } from '../../../deploy/src/restore-cli';
import { backupDatabase } from '../../../deploy/src/backup';
import { readNotes, writeNote } from './db-fixture';

describe('restore-cli', () => {
  it('refuses a backup that fails integrity_check', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-cli-'));
    const backup = join(dir, 'bad.sqlite');
    writeFileSync(backup, 'not-a-database');
    await expect(restoreFromBackup({
      backup, database: join(dir, 'tutor.sqlite'), service: 'tutor.service',
      paused: true, stop: async () => undefined, start: async () => undefined, inactive: async () => true,
    })).rejects.toThrow(/integrity/i);
  });

  it('requires pause for tutor.service and restores a checked backup', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-ok-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'old');
    await backupDatabase(live, backup);
    writeNote(live, 'new');
    await expect(restoreFromBackup({
      backup, database: live, service: 'tutor.service', paused: false,
      stop: async () => undefined, start: async () => undefined, inactive: async () => true,
    })).rejects.toThrow(/pause/i);
    await restoreFromBackup({
      backup, database: live, service: 'tutor.service', paused: true,
      stop: async () => undefined, start: async () => undefined, inactive: async () => true,
    });
    expect(readNotes(live)).toEqual(['old']);
  });
});
