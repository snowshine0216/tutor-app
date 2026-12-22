// A throwaway checkout (.git + backend/data) and a plain folder beside it, for the Bash guard's parent rules.
// Tests only hand command strings to the classifier: nothing here is ever run.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';

export const checkout = () => {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'bash-')));
  onTestFinished(() => rmSync(base, { recursive: true, force: true }));
  const root = join(base, 'co');
  const own = join(base, 'own');
  for (const dir of ['.git', 'backend/data', 'backend/src', 'qa/x', 'dist', 'node_modules'])
    mkdirSync(join(root, dir), { recursive: true });
  mkdirSync(join(own, 'backend'), { recursive: true });
  symlinkSync('backend', join(root, 'alias'));
  return { base, root, own };
};

// For folders inside a checkout() tree only: the live folder is never named or touched.
export const giveData = (dir: string) => mkdirSync(join(dir, 'backend', 'data'), { recursive: true });
export const linkDataAway = (root: string, store: string) => {
  mkdirSync(store, { recursive: true });
  rmSync(join(root, 'backend', 'data'), { recursive: true });
  symlinkSync(store, join(root, 'backend', 'data'));
};

// A temp copy or finished worktree: a repository with a backend folder and no data.
export const bareCopy = (dir: string) => ['.git', 'backend'].forEach(name => mkdirSync(join(dir, name), { recursive: true }));
export const linkData = (dir: string, store: string) => symlinkSync(store, join(dir, 'backend', 'data'));
