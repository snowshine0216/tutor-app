# Worksheet photo resilience plan

Scope is P1–P9 in docs/SPEC-photo-resilience.md. Base is 0a4f7c2a on fix/worksheet-timeout.

| Slice | Acceptance evidence |
|---|---|
| P1–P3 | Synthetic reading replies and a fixed-seed corrupt-question property preserve readable text, report omissions and retain strict inventory validation. Provider fakes prove retry and fallback. |
| P4 | Partial grades keep calculator and confirmation checks, reach the voice sheet, and bypass cache writes. Empty grades are rejected. |
| P5, P7, P9 | Fake timers and providers prove the shared deadline, retry cutoff, error codes and metadata-only diagnostics. |
| P6 | Both routes exercise the existing streaming helper. Browser-client tests check late failures and the deadline. |
| P8 | Both real browser journeys exercise progress and a partial result on the fake server. |

## Verification stages

- Quick required. Run focused red and green tests for each slice.
- Full required. Run unit tests, typecheck, static checks, feature map and browser journeys in the worktree. Clean-tree verification and independent grading require the reviewer's commit.
- Deep required. Exercise the parser property and malformed-input cases, plus fake-time retry and deadline boundaries. Run applicable mutation checks.
- Replay required. Run free grading and reading replay against existing fixtures and baselines.
- Live excluded. Only fake providers and free replay.
- Hosted pending authority. Local evidence is available for review.
- Release excluded. Worktree handoff only.
