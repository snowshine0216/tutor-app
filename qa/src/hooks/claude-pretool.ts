// Claude Code PreToolUse hook for Bash: deny or ask on one-way doors (docs/SPEC-qa.md Rule 4). Wired in .claude/settings.json.
import { readFileSync } from 'node:fs';
import { classifyCommand } from '../guard';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}') as { tool_input?: { command?: string } };
const d = classifyCommand(input.tool_input?.command ?? '');
if (d.decision !== 'allow') {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: d.decision, permissionDecisionReason: `[${d.rule}] ${d.reason}` },
  }));
}
process.exit(0);
