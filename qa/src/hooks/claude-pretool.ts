// Claude Code PreToolUse hook: deny or ask on one-way doors (docs/SPEC-qa.md Rule 4). Wired in .claude/settings.json.
// Fails closed: any error exits 2, which Claude Code treats as a block (review #4).
// The guard decides first. After it allows a Write/Edit/MultiEdit/NotebookEdit, the first write per target and session is
// denied once with the context brief (deliver-then-retry, T107 0b). The resolver is loaded lazily inside a fail-open
// boundary (T107 review #14): a broken context module never changes a guard decision. Bash writes carry no brief.
import { readFileSync } from 'node:fs';
import { handleEvent } from './pretool';

handleEvent(readFileSync(0, 'utf8'), process.env).then((r) => {
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  process.exit(0);
}).catch((e: Error) => {
  process.stderr.write(`qa guard hook failed, so the call is blocked: ${e.message}\n`);
  process.exit(2);
});
