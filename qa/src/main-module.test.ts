import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { isMainModule } from './main-module';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'tutor-linked-'));
symlinkSync(ROOT, join(dir, 'repo'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const runLinked = (file: string, ...args: string[]) => spawnSync(join(ROOT, 'node_modules/.bin/tsx'), [join(dir, 'repo/qa/src', file), ...args],
  { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });

it('a hosted gate started through a linked folder still runs, so it fails instead of passing without a check', { timeout: 30_000, meta: { guards: ['R362.46'] } }, () => {
  const grade = runLinked('hosted-grade.ts');
  expect([grade.status, grade.stderr]).toEqual([1, expect.stringMatching(/\S/)]);
  const part = runLinked('mutation-part-cli.ts', 'no-such-part');
  expect([part.status, part.stderr]).toEqual([2, expect.stringContaining('usage:')]);
});

it('a file that is only imported, or that does not exist, is not the started one', () => {
  expect(isMainModule(import.meta.url, join(ROOT, 'qa/src/main-module.ts'))).toBe(false);
  expect(isMainModule(import.meta.url, join(dir, 'missing.ts'))).toBe(false);
  expect(isMainModule(import.meta.url, '')).toBe(false);
});
