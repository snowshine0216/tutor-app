# T107 verification pilot: todo

Plan: [tutor-verification-example.md](tutor-verification-example.md). Criteria: `tasks/acceptance.yaml` T107.
Each slice lands as its own commit with a failing-first witness.

- [ ] **0a Repository context resolver** (CTX1, unit). Does each intended target (ReadButton.tsx, Remember.tsx, memory/question.ts) produce its applicable rules and neighbouring controls on a clean tree, with unmapped paths reported as a gap?
- [x] **0b Automatic client delivery** (CTX2, unit). Does a fresh Claude session receive the applicable brief before its first write, without a manual lookup, and with deny/ask decisions preserved?
  - 0b delivery: Claude Code Write/Edit/MultiEdit/NotebookEdit only, deliver-then-retry (first write per session, target, content digest and declarations digest is denied once with the brief; `TUTOR_CONTEXT_HOOK=off` disables it and leaves CTX2 UNPROVEN for that session). Bash/shell writes are unknown scope: no brief. Codex and other clients: UNPROVEN (no adapter). Real-client cold start (plan step 1) is UNPROVEN; only adapter event replays and the shell entry point were run.
- [ ] **A Reading handoff** (A1 ui, A2 unit). Does 下一题 then 读题目和选项 resume listening once on the new question when auto mode is on, while the same-question interruption rule still holds?
- [ ] **B Review receipts** (B1 ui, B2 unit). Does a confirmed manual save still say 已手动加入学习情况 after returning to the question, and a failed save never show success?
- [ ] **C Original figure in 学习情况: moved to T108** ([plan-figure-history.md](plan-figure-history.md), [todo-figure-history.md](todo-figure-history.md)). Split after Codex round 2 (parent, 2026-12-22): the code stays but is inert behind `FIGURES_ENABLED` (default off); C1-C3 are now T108 criteria.
- [ ] **FLAG Figures inert while FIGURES_ENABLED is off** (unit). With the flag off, are prompts, parsers, routes, history rows, voice payload, the sweeper and the Check/reading/voice pages identical to origin/main, and does the attempt POST still reject an unknown `diagram` payload?
- [ ] **H1 Parent review.** Has the parent reviewed and accepted the pilot?

- [ ] **T107 Verification pilot (0a, 0b, A, B, flag)** · See `qa/evidence/T107.yaml` for evidence bindings.
  - Accept: CTX1 context resolver, CTX2 adapter event replay, A2 reading handoff, B2 receipt source and FLAG figures inert (unit); A1 and B1 in browser journey J11 (ui); REPLAY free offline grading and reading replays (eval); H1 owner approval of the pilot and the split (human).
