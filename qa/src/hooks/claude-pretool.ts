// Claude Code PreToolUse hook: deny or ask on one-way doors (docs/SPEC-qa.md Rule 4). Wired in .claude/settings.json.
// Fails closed: any error exits 2, which Claude Code treats as a block (review #4).
import { readFileSync } from 'node:fs';
import { classifyToolUse, type ToolUse } from '../guard';

try {
  const d = classifyToolUse(JSON.parse(readFileSync(0, 'utf8') || '{}') as ToolUse);
  if (d.decision !== 'allow') {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: d.decision, permissionDecisionReason: `[${d.rule}] ${d.reason}` },
    }));
  }
  process.exit(0);
} catch (e) {
  process.stderr.write(`qa guard hook failed, so the call is blocked: ${(e as Error).message}\n`);
  process.exit(2);
}
