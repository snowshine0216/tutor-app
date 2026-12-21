import { describe, expect, it } from 'vitest';
import { resolveBase } from './check-args';

describe('resolveBase', () => {
  it('requires an explicit base for verify, even with --worktree', () => {
    for (const args of [[], ['--worktree'], ['--base'], ['--base', '--strict']]) {
      const r = resolveBase(args, 'verify');
      expect(r.ok).toBe(false);
      expect(r.ok === false && r.error).toMatch(/explicit --base/);
    }
  });

  it('accepts an explicit base for both commands', () => {
    expect(resolveBase(['--base', 'origin/main'], 'verify')).toEqual({ ok: true, base: 'origin/main', worktree: false });
    expect(resolveBase(['--base', 'x', '--worktree'], 'plan')).toEqual({ ok: true, base: 'x', worktree: true });
  });

  it('lets plan assume HEAD only together with --worktree', () => {
    expect(resolveBase(['--worktree'], 'plan')).toEqual({ ok: true, base: 'HEAD', worktree: true });
    const r = resolveBase([], 'plan');
    expect(r.ok === false && r.error).toMatch(/needs --base/);
  });
});
