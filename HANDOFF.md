# 拍照读题 · Open issues

**Changes required before merge** · `fix/photo-reading-turns` · reviewed application `190256f`

Start with [the offline reproduction](docs/qa/photo-reading-verification-190256f.md#offline-reproduction), then follow the [repair order and test commands](tasks/handoff-photo-reading-turns.md). The full suite passed but missed the following failures.

| Priority | ID | Remaining problem |
|---|---|---|
| P1 | F3 | After Orange, “Yes, please” creates a false mistake and “Yes, next one” stalls. “Repeat please” can also be graded and reveal the answer. |
| P1 | F4 | After praise and a meaning request, Yes to trying the current question can skip to the next one. |
| P1 | F1 | “Yes, ____” still drops the two-word key “I do” and gives no verdict for “Yes, I do.” |
| P1 | F2 | Incomplete answers can receive full credit. Contradictory keys can mark a correct answer wrong without confirmation. |
| P2 | F8 | A completed final text response can still ask “Do you understand?” or invite another question. |
| QA | Eval coverage | Duplicate 1 → 2 moves can hide a missing 4 → 5. Add separate checks for every required move, actual audio starts and saved attempts. |

## Still unverified

- On the affected iPad, check Safari talk volume, clipping, audio session restoration, camera/library selection, same-file retry and tab hide/resume.
- Live vision and realtime voice need an approved budget. Hosted CI, signed grading, merge and deployment remain unverified.

See the [verification report](docs/qa/photo-reading-verification-190256f.md) for evidence and acceptance criteria.
