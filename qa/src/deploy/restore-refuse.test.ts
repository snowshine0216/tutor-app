import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { backupDatabase, checkIntegrity } from '../../../deploy/src/backup';
import { restoreFromBackup } from '../../../deploy/src/restore-cli';
import { writeNote } from './db-fixture';

const dir = (): string => mkdtempSync(join(tmpdir(), 'tutor-restore-refuse-'));

const tutorDb = (path: string, note: string): void => {
  writeNote(path, note);
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY)');
  db.close();
};

const spies = () => {
  const seen = { stop: 0, start: 0 };
  return {
    seen,
    stop: async () => { seen.stop += 1; },
    start: async () => { seen.start += 1; },
    inactive: async () => true,
  };
};

describe('restore refuses a bad backup before touching the live database', () => {
  it('refuses a missing backup without creating it or stopping the service', { meta: { guards: ['R275.1'] } }, async () => {
    const root = dir();
    const live = join(root, 'tutor.sqlite');
    const backup = join(root, 'missing.sqlite');
    tutorDb(live, 'kept');
    const before = readFileSync(live);
    const io = spies();
    await expect(restoreFromBackup({
      backup, database: live, service: 'tutor.service', paused: true, ...io,
    })).rejects.toThrow(/missing|absent|not found|no such/i);
    expect(existsSync(backup)).toBe(false);
    expect(readFileSync(live).equals(before)).toBe(true);
    expect(io.seen.stop).toBe(0);
  });

  it('refuses an empty backup file and leaves the live database byte-identical', { meta: { guards: ['R275.2'] } }, async () => {
    const root = dir();
    const live = join(root, 'tutor.sqlite');
    const backup = join(root, 'empty.sqlite');
    tutorDb(live, 'kept');
    writeFileSync(backup, '');
    const before = readFileSync(live);
    const io = spies();
    await expect(restoreFromBackup({
      backup, database: live, service: 'tutor.service', paused: true, ...io,
    })).rejects.toThrow(/empty/i);
    expect(readFileSync(live).equals(before)).toBe(true);
    expect(io.seen.stop).toBe(0);
  });

  it('refuses a backup that lacks the tables its service needs', { meta: { guards: ['R275.3'] } }, async () => {
    const root = dir();
    const live = join(root, 'tutor.sqlite');
    const backup = join(root, 'notes-only.sqlite');
    tutorDb(live, 'kept');
    const notesOnly = new DatabaseSync(backup);
    notesOnly.exec('CREATE TABLE notes (note TEXT)');
    notesOnly.close();
    const before = readFileSync(live);
    await expect(restoreFromBackup({
      backup, database: live, service: 'tutor.service', paused: true, ...spies(),
    })).rejects.toThrow(/table|attempts|settings/i);
    expect(readFileSync(live).equals(before)).toBe(true);
  });

  it('refuses a Phoenix backup that lacks the projects table', { meta: { guards: ['R282.1'] } }, async () => {
    const root = dir();
    const live = join(root, 'phoenix.sqlite');
    const backup = join(root, 'notes-only.sqlite');
    tutorDb(live, 'kept');
    const notesOnly = new DatabaseSync(backup);
    notesOnly.exec('CREATE TABLE notes (note TEXT)');
    notesOnly.close();
    await expect(restoreFromBackup({
      backup, database: live, service: 'phoenix.service', paused: false, ...spies(),
    })).rejects.toThrow(/projects|table/i);
  });

  it('never creates a missing file or sidecar files while checking a WAL backup', { meta: { guards: ['R275.4'] } }, () => {
    const root = dir();
    const missing = join(root, 'gone.sqlite');
    expect(checkIntegrity(missing)).toBe(false);
    expect(existsSync(missing)).toBe(false);
    const wal = join(root, 'wal.sqlite');
    tutorDb(wal, 'wal-row');
    const open = new DatabaseSync(wal);
    open.exec('PRAGMA journal_mode = WAL');
    open.close();
    const before = readdirSync(root).slice().sort();
    expect(checkIntegrity(wal)).toBe(true);
    expect(readdirSync(root).slice().sort()).toEqual(before);
    expect(existsSync(`${wal}-wal`)).toBe(false);
    expect(existsSync(`${wal}-shm`)).toBe(false);
  });

  it('refuses to back up an empty source database', { meta: { guards: ['R275.5'] } }, async () => {
    const root = dir();
    const source = join(root, 'empty.sqlite');
    writeFileSync(source, '');
    await expect(backupDatabase(source, join(root, 'out.sqlite'))).rejects.toThrow(/empty/i);
    expect(existsSync(join(root, 'out.sqlite'))).toBe(false);
  });
});
