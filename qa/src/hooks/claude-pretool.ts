// Claude Code PreToolUse hook: deny or ask on one-way doors (docs/SPEC-qa.md Rule 4). Wired in .claude/settings.json.
// Fails closed: any error exits 2, which Claude Code treats as a block (review #4).
// After the guard allows a Write/Edit/MultiEdit/NotebookEdit, the first write per target and session is denied once with the
// context brief (deliver-then-retry, T106 0b). Bash writes are unknown scope: no brief. Resolver errors fail open.
import { readFileSync } from 'node:fs';
import { defaultDeps, handleEvent } from '../context/hook';

try {
  const r = handleEvent(readFileSync(0, 'utf8'), process.env, defaultDeps(process.env.CLAUDE_PROJECT_DIR));
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  process.exit(0);
} catch (e) {
  process.stderr.write(`qa guard hook failed, so the call is blocked: ${(e as Error).message}\n`);
  process.exit(2);
}
