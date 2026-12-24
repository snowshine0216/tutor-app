import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupDatabase } from '../../../deploy/src/backup';

it('removes its own partial file when a backup fails', { meta: { guards: ['R281.3'] } }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-partial-'));
  const source = join(dir, 'tutor.sqlite');
  const dest = join(dir, 'out.sqlite');
  writeFileSync(source, 'not-a-database');
  await expect(backupDatabase(source, dest)).rejects.toThrow();
  expect(existsSync(`${dest}.partial`)).toBe(false);
  expect(existsSync(dest)).toBe(false);
});
