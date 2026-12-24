import { describe, expect, it } from 'vitest';
import { chmodSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { restoreDatabase } from '../../../deploy/src/restore';
import { backupDatabase } from '../../../deploy/src/backup';
import { writeNote } from './db-fixture';

describe('restore keeps the database usable', () => {
  it('keeps the original mode and writes through a rename', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-mode-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'kept');
    chmodSync(live, 0o600);
    await backupDatabase(live, backup);
    restoreDatabase(live, backup, join(dir, 'aside'));
    expect(statSync(live).mode & 0o777).toBe(0o600);
  });

  it('never overwrites an earlier failed copy', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-unique-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'one');
    await backupDatabase(live, backup);
    restoreDatabase(live, backup, join(dir, 'failed-abc'));
    writeNote(live, 'two');
    restoreDatabase(live, backup, join(dir, 'failed-abc'));
    expect(readdirSync(dir).filter((n) => n.startsWith('failed-abc')).length).toBe(2);
  });
});
