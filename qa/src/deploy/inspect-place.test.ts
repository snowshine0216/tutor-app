import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { inspectDatabase, assertBackup } from '../../../deploy/src/inspect';
import { writeNote } from './db-fixture';

describe('inspect opens the database in place', () => {
  it('opens a WAL-mode file without copying it or creating sidecars', { meta: { guards: ['R288.1'] } }, () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-inspect-place-'));
    const path = join(root, 'tutor.sqlite');
    writeNote(path, 'in-place');
    const db = new DatabaseSync(path);
    db.exec('PRAGMA journal_mode = WAL');
    db.close();
    const before = readdirSync(root).slice().sort();
    expect(inspectDatabase(path).tables).toContain('notes');
    expect(readdirSync(root).slice().sort()).toEqual(before);
    expect(existsSync(`${path}-wal`)).toBe(false);
    const src = readFileSync(new URL('../../../deploy/src/inspect.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/immutable/);
    expect(src).not.toMatch(/tmpdir|mkdtemp|copyFileSync/);
  });

  it('refuses a backup that has a non-empty WAL sidecar', { meta: { guards: ['R288.2'] } }, () => {
    const root = mkdtempSync(join(tmpdir(), 'tutor-inspect-wal-'));
    const path = join(root, 'backup.sqlite');
    writeNote(path, 'backup-row');
    const db = new DatabaseSync(path);
    db.exec('CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY)');
    db.close();
    writeFileSync(`${path}-wal`, 'not-empty-wal');
    expect(() => assertBackup(path, 'tutor.service')).toThrow(/wal/i);
  });
});
