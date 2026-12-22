// Resolver edge of the Claude PreToolUse context delivery: delivery records + current file digests. Decisions live in delivery.ts.
// Loaded lazily by hooks/pretool.ts, so an error in any context module can never stop the guard (T107 review #14).
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveTarget } from '../paths';
import { claimRecord, markDelivered, recordState } from './cache';
import { digest, keyOf, message, targetsOf, type WriteUse } from './delivery';
import { loadWorld } from './load';
import { resolveContext } from './resolve';
import type { Brief, Input, World } from './types';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export type Deps = {
  root: string; cacheDir: string; load: () => World; resolve: (i: Input, w: World) => Brief;
};
const cacheName = () => `tutor-context-hook-${process.getuid ? process.getuid() : 'user'}`;
export const defaultDeps = (root = ROOT): Deps => ({ root, cacheDir: join(tmpdir(), cacheName()), load: () => loadWorld(root), resolve: resolveContext });
export type Outcome = { reason?: string; warn?: string; acknowledge?: () => void };

const read = (p: string): string => (existsSync(p) ? readFileSync(p, 'utf8') : 'absent');
const recordKey = (d: Deps, key: string) => `${d.root}|${key}`;

const deliver = (target: string, session: string, d: Deps): Outcome => {
  const targets = [target];
  const reason = message(d.resolve({ targets }, d.load()), targets);
  const hash = digest(reason);
  const policy = digest(read(join(d.root, 'qa/src/context/declarations.ts')));
  const key = recordKey(d, keyOf({ session, policy, briefDigest: { [target]: hash } }, target));
  const args = [d.cacheDir, key, hash] as const;
  if (claimRecord(...args)) return { reason, acknowledge: () => markDelivered(...args) };
  if (recordState(...args) === 'delivered') return {};
  return { warn: 'context delivery pending in another hook, allowing concurrent write' };
};

/** Call only for allowed tool uses. Never throws: a resolver or cache failure fails open with a warning. */
export const contextOutcome = (use: WriteUse, env: Record<string, string | undefined>, d: Deps): Outcome => {
  if (env.TUTOR_CONTEXT_HOOK === 'off') return {};
  try {
    const [target] = targetsOf(use, resolveTarget(d.root, '/').physical);
    return target ? deliver(target, use.session_id ?? '', d) : {};
  } catch (e) {
    return { warn: `context delivery skipped (fail open): ${(e as Error).message}` };
  }
};
