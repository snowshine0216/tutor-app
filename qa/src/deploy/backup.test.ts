import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { backupAndPrune } from '../../../deploy/src/backup';
import { integrityOk, readNotes, writeNote } from './db-fixture';

describe('sqlite backup', () => {
  it('copies a WAL database with its newest row and checks the copy', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-backup-'));
    const source = join(dir, 'tutor.sqlite');
    const folder = join(dir, 'backups');
    mkdirSync(folder);
    writeNote(source, 'old');
    writeNote(source, 'newest');
    await backupAndPrune({ source, folder, days: 14, now: new Date('2026-12-24T03:30:00+08:00') });
    const copies = readdirSync(folder).filter((n) => n.endsWith('.sqlite'));
    expect(copies).toHaveLength(1);
    expect(readNotes(join(folder, copies[0]!))).toEqual(['old', 'newest']);
    expect(integrityOk(join(folder, copies[0]!))).toBe(true);
  });
  it('copies the newest WAL row while the source connection is still open', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-backup-wal-'));
    const source = join(dir, 'tutor.sqlite');
    const folder = join(dir, 'backups');
    mkdirSync(folder);
    const db = new DatabaseSync(source);
    db.exec('PRAGMA journal_mode = WAL; CREATE TABLE notes (note TEXT);');
    db.prepare('INSERT INTO notes (note) VALUES (?)').run('only-in-wal');
    await backupAndPrune({ source, folder, days: 14, now: new Date('2026-12-24T03:30:00+08:00') });
    db.close();
    const copies = readdirSync(folder).filter((n) => n.endsWith('.sqlite'));
    expect(readNotes(join(folder, copies[0]!))).toEqual(['only-in-wal']);
  });
  it('does not prune older backups when the new backup fails', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-backup-fail-'));
    const folder = join(dir, 'backups');
    mkdirSync(folder);
    const stale = join(folder, 'old.sqlite');
    writeFileSync(stale, 'keep-me');
    utimesSync(stale, new Date('2026-01-01'), new Date('2026-01-01'));
    await expect(backupAndPrune({ source: join(dir, 'missing.sqlite'), folder, days: 14, now: new Date('2026-12-24T03:30:00+08:00') })).rejects.toThrow();
    expect(readdirSync(folder)).toContain('old.sqlite');
  });
  it('prunes backups older than the keep window only after a successful copy', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-backup-prune-'));
    const source = join(dir, 'tutor.sqlite');
    const folder = join(dir, 'backups');
    mkdirSync(folder);
    writeNote(source, 'row');
    const stale = join(folder, 'old.sqlite');
    writeFileSync(stale, 'gone');
    utimesSync(stale, new Date('2026-01-01'), new Date('2026-01-01'));
    await backupAndPrune({ source, folder, days: 14, now: new Date('2026-12-24T03:30:00+08:00') });
    expect(readdirSync(folder)).not.toContain('old.sqlite');
  });
});
