// One PreToolUse invocation (docs/SPEC-qa.md Rule 4, T107 0b). The guard decides first, on the logical and the physical path (N8); the context
// resolver is imported lazily and only for an allowed write, inside a fail-open boundary (T107 review #10, #14).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { classifyToolUse, type ToolUse } from '../guard';
import { resolveTarget } from '../paths';

export type Env = Record<string, string | undefined>;
export type Event = ToolUse & { session_id?: string };
export type ContextOutcome = import('../context/deliver').Outcome;
type Output = { stdout: string; stderr: string; acknowledge?: () => void };

// The brief is already on stdout: a failed acknowledgement leaves the record pending (re-delivered later), never a block.
const acknowledged = (ack?: () => void) => {
  try { ack?.(); } catch (e) { writeFileSync(2, `context acknowledgement failed (fail open): ${(e as Error).message}\n`); }
};

export const emit = (r: Output, write = (text: string) => writeFileSync(1, text)) => {
  if (r.stdout) {
    write(r.stdout);
    acknowledged(r.acknowledge);
  }
  if (r.stderr) writeFileSync(2, r.stderr);
};
export type ContextEdge = (use: Event, env: Env) => ContextOutcome;
export type EdgeLoader = (root: string) => Promise<ContextEdge>;

const WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export const defaultLoader: EdgeLoader = async (root) => {
  const m = await import('../context/deliver');
  const deps = m.defaultDeps(root);
  return (use, env) => m.contextOutcome(use, env, deps);
};

const FILE_KEYS = ['file_path', 'notebook_path'] as const;
/** The event with every file target replaced by its canonical absolute path. */
export const canonicalUse = (u: Event, base: string): Event => ({
  ...u,
  tool_input: u.tool_input && Object.fromEntries(Object.entries(u.tool_input).map(([k, v]) =>
    [k, (FILE_KEYS as readonly string[]).includes(k) && typeof v === 'string' && v ? resolveTarget(v, base).physical : v])),
});

const out = (decision: string, reason: string) => JSON.stringify({
  hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
});
const QUIET = { stdout: '', stderr: '' };

const deliver = async (use: Event, env: Env, root: string, load: EdgeLoader) => {
  try {
    const c = (await load(root))(use, env);
    return c.reason ? { stdout: out('deny', c.reason), stderr: '', acknowledge: c.acknowledge } : { stdout: '', stderr: c.warn ? `${c.warn}\n` : '' };
  } catch (e) {
    return { stdout: '', stderr: `context delivery skipped (fail open): ${(e as Error).message}\n` };
  }
};

export const handleEvent = async (raw: string, env: Env, load: EdgeLoader = defaultLoader): Promise<Output> => {
  const parsed = JSON.parse(raw || '{}') as Event;
  const root = env.CLAUDE_PROJECT_DIR || REPO_ROOT;
  const use = canonicalUse(parsed, parsed.cwd || root);
  const g = classifyToolUse({ ...parsed, cwd: parsed.cwd || root }, root);
  if (g.decision !== 'allow') return { stdout: out(g.decision, `[${g.rule}] ${g.reason}`), stderr: '' };
  if (env.TUTOR_CONTEXT_HOOK === 'off' || !WRITE_TOOLS.includes(use.tool_name ?? '')) return QUIET;
  return deliver(use, env, root, load);
};
