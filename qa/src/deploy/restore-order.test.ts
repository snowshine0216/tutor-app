import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { restoreDatabase } from '../../../deploy/src/restore';
import { backupDatabase } from '../../../deploy/src/backup';
import { readNotes, writeNote } from './db-fixture';

describe('restore writes the replacement before moving the live files', () => {
  it('leaves the live database untouched when the backup cannot be copied', { meta: { guards: ['R276.1'] } }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-copy-'));
    const live = join(dir, 'tutor.sqlite');
    writeNote(live, 'kept');
    const before = readFileSync(live);
    expect(() => restoreDatabase(live, join(dir, 'missing.sqlite'), join(dir, 'aside'))).toThrow();
    expect(readFileSync(live).equals(before)).toBe(true);
    expect(readdirSync(dir).some((name) => name.endsWith('.restore'))).toBe(false);
    expect(existsSync(join(dir, 'aside'))).toBe(false);
  });

  it('puts the live files back when the replacement cannot take the live name', { meta: { guards: ['R276.2'] } }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-restore-putback-'));
    const live = join(dir, 'tutor.sqlite');
    const backup = join(dir, 'backup.sqlite');
    writeNote(live, 'kept');
    await backupDatabase(live, backup);
    const before = readFileSync(live);
    expect(() => restoreDatabase(live, backup, join(dir, 'aside'), () => { throw new Error('rename blocked'); })).toThrow(/rename blocked/);
    expect(readFileSync(live).equals(before)).toBe(true);
    expect(readNotes(live)).toEqual(['kept']);
    expect(readdirSync(dir).some((name) => name.endsWith('.restore'))).toBe(false);
  });
});
