// The wiring of the PreToolUse guard. This proves what .claude/settings.json says, not what Claude Code does with it.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

type Handler = { type: string; command: string; timeout?: unknown; onFailure?: unknown };
type Group = { matcher: string; hooks: Handler[] };

const SETTINGS = join(resolve(import.meta.dirname, '../../..'), '.claude/settings.json');
const groups = (JSON.parse(readFileSync(SETTINGS, 'utf8')) as { hooks: { PreToolUse: Group[] } }).hooks.PreToolUse;
const guarding = groups.flatMap((g) => g.hooks.filter((h) => h.command.includes('qa/hooks/claude-pretool.sh'))
  .map((handler) => ({ tools: g.matcher.split('|'), handler })));

describe('.claude/settings.json: the PreToolUse guard', () => {
  it('blocks on a failed hook for every tool that can run a command or write a file', { meta: { guards: ['R257.1'] } }, () => {
    expect(guarding).toHaveLength(1);
    const [{ tools, handler }] = guarding as [(typeof guarding)[number]];
    expect(tools).toEqual(expect.arrayContaining(['Bash', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit']));
    expect(handler.timeout).toEqual(expect.any(Number));
    expect(handler.onFailure).toBe('block'); // on the handler: a matcher group has no such field
  });
});
