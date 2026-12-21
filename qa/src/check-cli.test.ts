import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const tsx = join(ROOT, 'node_modules', '.bin', 'tsx');
const run = (file: string, args: string[]) => spawnSync(tsx, [join(ROOT, 'qa', 'src', file), ...args], { cwd: ROOT, encoding: 'utf8' });

describe('trust-loop bridge CLIs refuse a vacuous comparison', () => {
  it('checks:verify exits 2 without --base', () => {
    const r = run('check-cli.ts', ['--strict']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/needs an explicit --base/);
  });

  it('checks:plan exits 2 without --base unless --worktree', () => {
    const r = run('check-policy.ts', []);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/needs --base/);
  });
});
