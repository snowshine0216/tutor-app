// Resolver edge of the Claude PreToolUse context delivery: delivery records + current file digests. Decisions live in delivery.ts.
// Loaded lazily by hooks/pretool.ts, so an error in any context module can never stop the guard (T107 review #14).
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveTarget } from '../paths';
import { claimRecord, hasRecord } from './cache';
import { digest, keyOf, message, pending, targetsOf, type Inputs, type WriteUse } from './delivery';
import { loadWorld } from './load';
import { resolveContext } from './resolve';
import type { Brief, Input, World } from './types';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export type Deps = {
  root: string; cacheDir: string; load: () => World; resolve: (i: Input, w: World) => Brief;
};
const cacheName = () => `tutor-context-hook-${process.getuid ? process.getuid() : 'user'}`;
export const defaultDeps = (root = ROOT): Deps => ({ root, cacheDir: join(tmpdir(), cacheName()), load: () => loadWorld(root), resolve: resolveContext });
export type Outcome = { reason?: string; warn?: string };

const read = (p: string): string => (existsSync(p) ? readFileSync(p, 'utf8') : 'absent');
const recordKey = (d: Deps, key: string) => `${d.root}|${key}`;

const inputsFor = (use: WriteUse, targets: string[], d: Deps, world: World): Inputs => ({
  session: use.session_id ?? '',
  briefDigest: Object.fromEntries(targets.map((t) => [t, digest(message(d.resolve({ targets: [t] }, world), [t]))])),
  policy: digest(read(join(d.root, 'qa/src/context/declarations.ts'))),
});

/** Call only for allowed tool uses. Never throws: a resolver or cache failure fails open with a warning. */
export const contextOutcome = (use: WriteUse, env: Record<string, string | undefined>, d: Deps): Outcome => {
  if (env.TUTOR_CONTEXT_HOOK === 'off') return {};
  try {
    const targets = targetsOf(use, resolveTarget(d.root, '/').physical);
    if (!targets.length) return {};
    const world = d.load();
    const i = inputsFor(use, targets, d, world);
    const delivered = new Set(targets.filter((t) => hasRecord(d.cacheDir, recordKey(d, keyOf(i, t)))).map((t) => keyOf(i, t)));
    const todo = pending(targets, delivered, i);
    if (!todo.length) return {};
    message(d.resolve({ targets: todo }, world), todo); // a resolver failure surfaces before anything is claimed
    // N12: claim each key by exclusive creation; only the claimant delivers, a concurrent loser allows silently.
    const mine = todo.filter((t) => claimRecord(d.cacheDir, recordKey(d, keyOf(i, t))));
    if (!mine.length) return {};
    return { reason: message(d.resolve({ targets: mine }, world), mine) };
  } catch (e) {
    return { warn: `context delivery skipped (fail open): ${(e as Error).message}` };
  }
};
