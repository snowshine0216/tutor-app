import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { restoreDatabase } from '../../../deploy/src/restore';
import { backupDatabase } from '../../../deploy/src/backup';
import { readNotes, writeNote } from './db-fixture';

describe('restore with leftover WAL files', () => {
  it('restores the backup even when -wal and -shm sit beside the live database', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-wal-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'kept');
    await backupDatabase(live, backup);
    writeNote(live, 'lost-after-backup');
    writeFileSync(`${live}-wal`, 'stale-wal');
    writeFileSync(`${live}-shm`, 'stale-shm');
    restoreDatabase(live, backup, join(dir, 'aside'));
    expect(readNotes(live)).toEqual(['kept']);
    expect(existsSync(`${live}-wal`)).toBe(false);
    expect(existsSync(join(dir, 'aside'))).toBe(true);
  });
  it('does not replay a leftover WAL row onto the restored backup', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-wal-open-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'kept');
    await backupDatabase(live, backup);
    const open = new DatabaseSync(live);
    open.exec('PRAGMA journal_mode = WAL;');
    open.prepare('INSERT INTO notes (note) VALUES (?)').run('lost-after-backup');
    restoreDatabase(live, backup, join(dir, 'aside'));
    open.close();
    expect(readNotes(live)).toEqual(['kept']);
  });
});
