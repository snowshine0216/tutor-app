import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreFromBackup } from '../../../deploy/src/restore-cli';
import { backupDatabase } from '../../../deploy/src/backup';
import { readNotes, writeNote } from './db-fixture';
import './test-timeout';

describe('restore-cli', () => {
  it('releases the deploy lock when the CLI refuses a Tutor restore', { meta: { guards: ['R292.6'] } }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-refusal-'));
    const cli = fileURLToPath(new URL('../../../deploy/src/restore-cli.ts', import.meta.url));
    const backup = join(dir, 'backup.sqlite');
    writeNote(backup, 'answer');
    try {
      const result = spawnSync(process.execPath, [cli, backup, join(dir, 'tutor.sqlite'), 'tutor.service'], {
        encoding: 'utf8', timeout: 2_000, cwd: dir,
        env: { PATH: '', TUTOR_DATA_DIR: dir, TUTOR_DEPLOY_STATE: dir, TUTOR_CURRENT: join(dir, 'current') },
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('pause tutor deploys first');
      expect(existsSync(join(dir, 'lock'))).toBe(false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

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
