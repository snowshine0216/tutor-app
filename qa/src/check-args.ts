// Pure: CLI base resolution. A vacuous base (HEAD against itself) must be chosen explicitly, never defaulted.
export const argValue = (args: readonly string[], flag: string): string | undefined => {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
};

export type BaseChoice = { ok: true; base: string; worktree: boolean } | { ok: false; error: string };

export const resolveBase = (args: readonly string[], mode: 'plan' | 'verify'): BaseChoice => {
  const explicit = argValue(args, '--base');
  const worktree = args.includes('--worktree');
  if (mode === 'verify' && worktree) return { ok: false, error: 'checks:verify: --worktree is planning-only (checks:plan); a clean run proves nothing about uncommitted edits, so commit and verify that commit' };
  if (explicit && !explicit.startsWith('--')) return { ok: true, base: explicit, worktree };
  if (mode === 'plan' && worktree) return { ok: true, base: 'HEAD', worktree };
  return { ok: false, error: mode === 'plan'
    ? 'checks:plan needs --base <rev> (HEAD is only assumed together with --worktree)'
    : 'checks:verify needs an explicit --base <rev> (for example origin/main): comparing HEAD with itself proves nothing' };
};
