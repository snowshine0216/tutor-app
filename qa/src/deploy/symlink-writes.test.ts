import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { backupDatabase } from '../../../deploy/src/backup';
import { restoreDatabase } from '../../../deploy/src/restore';
import { readNotes, writeNote } from './db-fixture';

const restoreThroughLinks = (dir: string, live: string, backup: string, target: string): void => {
  symlinkSync(target, `${live}.restore`);
  restoreDatabase(live, backup, join(dir, 'aside'));
  expect(readNotes(live)).toEqual(['backup']);
  const plantedAside = join(dir, 'planted-aside');
  symlinkSync(join(dir, 'nonexistent'), plantedAside);
  restoreDatabase(live, backup, plantedAside);
  expect(readNotes(live)).toEqual(['backup']);
  const linked = join(dir, 'linked-live');
  symlinkSync(target, linked);
  expect(() => restoreDatabase(linked, backup, join(dir, 'aside'))).toThrow(/symlink|symbolic link/i);
};

const backupThroughLinks = async (dir: string, live: string, target: string): Promise<void> => {
  const dest = join(dir, 'copy.sqlite');
  symlinkSync(target, dest);
  symlinkSync(target, `${dest}.partial`);
  await backupDatabase(live, dest);
  expect(readNotes(dest)).toEqual(['backup']);
};

it('restore and backup leave planted symlink targets and their modes unchanged', { meta: { guards: ['R295.2'] } }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-link-targets-'));
  const live = join(dir, 'live.sqlite');
  const backup = join(dir, 'backup.sqlite');
  const target = join(dir, 'target.sqlite');
  try {
    for (const path of [live, backup, target]) writeNote(path, path === backup ? 'backup' : 'kept');
    chmodSync(target, 0o640);
    const before = readFileSync(target);
    restoreThroughLinks(dir, live, backup, target);
    expect(readFileSync(target)).toEqual(before);
    await backupThroughLinks(dir, live, target);
    expect(readFileSync(target)).toEqual(before);
    expect(statSync(target).mode & 0o777).toBe(0o640);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
