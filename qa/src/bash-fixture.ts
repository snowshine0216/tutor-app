// A throwaway checkout (.git + backend/data) and a plain folder beside it, for the Bash guard's parent rules.
// Tests only hand command strings to the classifier: nothing here is ever run.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, onTestFinished } from 'vitest';
import { classifyCommand } from './commands';

const build = () => {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'bash-')));
  const root = join(base, 'co');
  const own = join(base, 'own');
  for (const dir of ['.git', 'backend/data', 'backend/src', 'qa/x', 'dist', 'node_modules'])
    mkdirSync(join(root, dir), { recursive: true });
  mkdirSync(join(own, 'backend'), { recursive: true });
  symlinkSync('backend', join(root, 'alias'));
  return { base, root, own };
};
const remove = ({ base }: { base: string }) => rmSync(base, { recursive: true, force: true });

export const checkout = () => {
  const tree = build();
  onTestFinished(() => remove(tree));
  return tree;
};

const filled = () => {
  const tree = build();
  for (let i = 0; i < 4096; i++) mkdirSync(join(tree.root, `many/d${i}`), { recursive: true });
  return tree;
};
/** One checkout with 4096 folders in many/ for a whole test file: built at first use, removed after the last test. */
export const crowdedCheckout = () => {
  let tree: ReturnType<typeof build> | undefined;
  afterAll(() => { if (tree) remove(tree); });
  return () => (tree ??= filled());
};

// Time limits count this thread's CPU time: on a loaded machine a test waits without the guard doing more work.
export const cpuMs = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
};
// The PreToolUse hook is cut off after 15 s, so a decision must come well before.
const QUICK = 10_000;
export const expectQuick = (from: number, label: string) =>
  expect.soft(cpuMs() - from, `${label}: CPU milliseconds`).toBeLessThan(QUICK);

export const denies = (cwd: string, ...cmds: string[]) => {
  for (const cmd of cmds) expect.soft(classifyCommand(cmd, cwd).rule, cmd).toBe('G1');
};
export const allows = (cwd: string, ...cmds: string[]) => {
  for (const cmd of cmds) expect.soft(classifyCommand(cmd, cwd).decision, cmd).toBe('allow');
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
