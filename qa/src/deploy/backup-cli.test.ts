import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupAndPrune } from '../../../deploy/src/backup';
import { writeNote } from './db-fixture';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../deploy-files/files';
import './test-timeout';

describe('backup files', () => {
  it('names the copy after the source database and keeps it 0600', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-backup-name-'));
    const source = join(dir, 'phoenix.sqlite');
    const folder = join(dir, 'backups');
    mkdirSync(folder);
    writeNote(source, 'row');
    await backupAndPrune({ source, folder, days: 14, now: new Date('2026-12-24T03:30:00+08:00') });
    const copies = readdirSync(folder);
    expect(copies.some((n) => n.startsWith('phoenix-') && n.endsWith('.sqlite'))).toBe(true);
    expect(copies.some((n) => n.includes('.partial'))).toBe(false);
    expect(statSync(join(folder, copies.find((n) => n.endsWith('.sqlite'))!)).mode & 0o777).toBe(0o600);
  });

  it('rejects a non-positive or non-numeric days value', () => {
    const cli = join(ROOT, 'deploy/src/backup-cli.ts');
    const bad = spawnSync(process.execPath, ['--import', 'tsx', cli, 'a.sqlite', 'b', '0'], { encoding: 'utf8' });
    const nan = spawnSync(process.execPath, ['--import', 'tsx', cli, 'a.sqlite', 'b', 'nope'], { encoding: 'utf8' });
    expect(bad.status).not.toBe(0);
    expect(nan.status).not.toBe(0);
  });
});
