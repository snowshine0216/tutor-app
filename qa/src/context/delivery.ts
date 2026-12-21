// Pure decision logic for pre-write context delivery (T106 0b). The hook edge owns the cache and the file system.
import { createHash } from 'node:crypto';
import { isAbsolute, relative } from 'node:path';
import { renderBrief } from './render';
import type { Brief } from './types';

export type WriteUse = { tool_name?: string; session_id?: string; tool_input?: { file_path?: string; notebook_path?: string } };

export const WRITE_TOOLS: readonly string[] = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
export const MAX_LINES = 40;
export const digest = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** Repo-relative targets of one write tool call; paths outside the repository carry no obligations. */
export const targetsOf = (use: WriteUse, root: string): string[] => {
  const raw = use.tool_input?.file_path ?? use.tool_input?.notebook_path;
  if (!WRITE_TOOLS.includes(use.tool_name ?? '') || !raw) return [];
  const rel = isAbsolute(raw) ? relative(root, raw) : raw.replace(/^\.\//, '');
  return rel.startsWith('..') || rel === '' ? [] : [rel];
};

// briefDigest: digest of the rendered brief for that target (what the agent was told), never of the target's own content.
export type Inputs = { session: string; briefDigest: Readonly<Record<string, string>>; policy: string };
export const keyOf = (i: Inputs, path: string): string => [i.session || 'nosession', path, i.briefDigest[path] ?? 'none', i.policy].join('|');

export const pending = (targets: readonly string[], delivered: ReadonlySet<string>, i: Inputs): string[] =>
  targets.filter((t) => !delivered.has(keyOf(i, t)));

const HEADER = 'Context delivered before your first write (repository resolver, T106). Retry the same edit; it will then be allowed.';
const FOOTER = (paths: readonly string[]) =>
  `Full brief: npm run context -- ${paths.join(' ')}. TUTOR_CONTEXT_HOOK=off disables this delivery; the CTX2 delivery claim is then UNPROVEN for that session.`;

/** Bounded message: the brief renders rules, checks and criteria first, so truncation drops the least direct lines. */
export const message = (brief: Brief, paths: readonly string[]): string => {
  const body = renderBrief(brief).split('\n');
  const room = MAX_LINES - 3;
  const shown = body.length > room ? [...body.slice(0, room - 1), `... ${body.length - room + 1} more lines: see the full brief`] : body;
  return [HEADER, ...shown, FOOTER(paths)].join('\n');
};
