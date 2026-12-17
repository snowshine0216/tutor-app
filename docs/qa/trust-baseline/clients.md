# A03 · Client and checkout baseline

**2026-12-17 · Local observations** · Global configuration working tree based on `0d27e4c` with pre-existing edits. Compared installed files, commands, project pointers and isolated hook behavior. Configuration presence does not establish that every client loaded it. No agent CLI conversation, key operation, provider call, remote settings change or push was required.

## Instruction sources

| Client or layer | Observed | Missing, conflicting or unverified |
|---|---|---|
| Claude Code | `claude` installed. `~/.claude/CLAUDE.md` requires planning, binary scoring and allows a qualified safe-merge exception. Verification and correction skills link into the shared skill directory. | Separate `~/.claude/AGENTS.md` still mentions the older workflow. Whether a given session reads it is unknown. Only Tutor declares a Claude PreToolUse hook here. |
| Codex | `codex` installed. This session received project instructions and the global planning and explicit protected-merge rules. | `~/.codex/AGENTS.md` points to missing `docs/agents/model-routing.md` under the shared root. Removal commit `f581146` explains the broken reference. No equivalent global binary-scoring rule in that file. No evidence that Claude-specific guards run here. |
| Antigravity | `agy` installed. Both projects offer repository-level instructions and shared skill links. | No `~/.gemini/GEMINI.md` or `gemini` binary found. Client discovery, read-only grading and hook execution are unverified. A different CLI name does not establish support. |
| Shared | `~/.agents/AGENTS.md` defers to the project. Creation, maintenance and correction skills exist. | No shared operating contract installed. File presence does not guarantee client discovery. |
| Both projects | `AGENTS.md` points to `CLAUDE.md`. Project skill links resolve in primary and disposable worktrees. | Tutor permits a limited safe merge, Codex requires explicit approval. Daybook reserves publishing and approval. Use the stricter applicable authorization. |

## Reproduced checkout behavior

| Project | Primary and disposable revisions | Checks and limitations |
|---|---|---|
| Tutor | Primary `e47062e`, linked planning checkout and disposable `32a4f01` | `git rev-parse --git-path hooks` points to the primary checkout's absolute `.githooks` in all three. This can select a different hook version from the candidate. Git pre-commit uses the active checkout's dependencies. |
| Daybook | Primary and disposable `a8fe744`, detached historical grade `2310de6` | Relative `.githooks` selects the checkout's pre-push hook. It depends on an available verification run plus the trusted public key. A fresh checkout cannot infer the missing evidence. |

1. On Tutor, passed synthetic tool descriptions to `qa/hooks/claude-pretool.sh` via stdin. The classifier permitted a status query and requested approval for a hypothetical paid test. The command inside the JSON was never executed.
2. Without installed dependencies, the disposable Tutor hook blocked status with exit 2 and allowed an install description. `git hook run pre-commit` returned 126 for missing local `tsx`. After copying existing dependency directories, the same empty-index probe exited zero and `npm run verify:checks` passed all eight checks with an empty home and no environment file.
3. Daybook's disposable checkout passed offline verification with no environment file. Feeding simulated ref records to `git hook run --to-stdin=FILE pre-push` rejected a merge tip lacking a single implementation parent. The signed grade tip plus a copy of run `20261217T021936Z` passed with its original implementation parent. No ref was pushed.
4. Primary checkouts had environment files. The disposable worktrees did not. Checked presence only. Keep credential discovery explicit and separate from replay.

**Handoff to later phases** · Test relative hook selection on Tutor, enforce each project's requirements independently of local hooks, check real client discovery with disposable settings and preserve explicit authorization on conflict. Remote branch rules and cross-client parity remain unknown.
