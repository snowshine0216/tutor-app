// Edge of the Claude PreToolUse context delivery: session cache + current file digests. Decisions live in delivery.ts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, keyOf, message, pending, targetsOf, type Inputs, type WriteUse } from './delivery';
import { classifyToolUse, type ToolUse } from '../guard';
import { loadWorld } from './load';
import { resolveContext } from './resolve';
import type { Brief, Input, World } from './types';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export type Deps = {
  root: string; cacheDir: string; load: () => World; resolve: (i: Input, w: World) => Brief;
};
export const defaultDeps = (root = ROOT): Deps => ({ root, cacheDir: join(tmpdir(), 'tutor-context-hook'), load: () => loadWorld(root), resolve: resolveContext });
export type Outcome = { reason?: string; warn?: string };

const read = (p: string): string => (existsSync(p) ? readFileSync(p, 'utf8') : 'absent');
const cacheFile = (d: Deps, session: string) => join(d.cacheDir, `${digest(d.root + '|' + (session || 'nosession'))}.json`);
const loadCache = (f: string): Set<string> => new Set(existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as string[]) : []);
const saveCache = (f: string, d: Deps, keys: Set<string>) => { mkdirSync(d.cacheDir, { recursive: true }); writeFileSync(f, JSON.stringify([...keys])); };

const inputsFor = (use: WriteUse, targets: string[], d: Deps, world: World): Inputs => ({
  session: use.session_id ?? '',
  briefDigest: Object.fromEntries(targets.map((t) => [t, digest(message(d.resolve({ targets: [t] }, world), [t]))])),
  policy: digest(read(join(d.root, 'qa/src/context/declarations.ts'))),
});

/** Call only for allowed tool uses. Never throws: a resolver failure fails open with a warning. */
export const contextOutcome = (use: WriteUse, env: Record<string, string | undefined>, d: Deps): Outcome => {
  if (env.TUTOR_CONTEXT_HOOK === 'off') return {};
  try {
    const targets = targetsOf(use, d.root);
    if (!targets.length) return {};
    const world = d.load();
    const i = inputsFor(use, targets, d, world);
    const file = cacheFile(d, i.session);
    const delivered = loadCache(file);
    const todo = pending(targets, delivered, i);
    if (!todo.length) return {};
    const reason = message(d.resolve({ targets: todo }, world), todo);
    saveCache(file, d, new Set([...delivered, ...todo.map((t) => keyOf(i, t))]));
    return { reason };
  } catch (e) {
    return { warn: `context delivery skipped (fail open): ${(e as Error).message}` };
  }
};

const out = (decision: string, reason: string) => JSON.stringify({
  hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
});

/** One hook invocation: the permission guard decides first; only allowed writes get the brief. */
export const handleEvent = (raw: string, env: Record<string, string | undefined>, d: Deps): { stdout: string; stderr: string } => {
  const use = JSON.parse(raw || '{}') as ToolUse & WriteUse;
  const g = classifyToolUse(use);
  if (g.decision !== 'allow') return { stdout: out(g.decision, `[${g.rule}] ${g.reason}`), stderr: '' };
  const c = contextOutcome(use, env, d);
  return { stdout: c.reason ? out('deny', c.reason) : '', stderr: c.warn ? c.warn + '\n' : '' };
};
