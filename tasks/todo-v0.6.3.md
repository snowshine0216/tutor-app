# Tasks: v0.6.3 (spec `docs/SPEC-v0.6.3.md`)

- [x] **T89 Reading a question is just reading (H1, D58, R69).** Persona and `sheetText.next`.
  - Accept: persona says read-only for 读题/什么意思, English maths read in English then meaning in Chinese, English subject reads every option in English with no explanation, tips only after 怎么做 (prompt tests, failing on 0.6.2); `sheetText.next` says read, not 讲 (unit); R60/R61 tests unchanged.
  - Done: persona and `sheetText` tests red on 0.6.2, green after; free replay `npm run eval -- grading` unchanged (Qwen 99.0 %, `qa/runs/20261214-120624-8a7acd7-eval-grading-synthetic-replay`).
  - Open (parent): a live 聊一聊 try on an English sheet and an English maths sheet.
- [x] **T90 Numbers in English are spoken in English (H2, D59 D60, R70).** `shared/src/spoken.ts`, applied in runner, relay, routes/voice.
  - Accept: "8 cards" → "eight cards", 0–100, times/decimals/ordinals/Chinese untouched (unit); tool results, new-photo sheet and 拍照读题 page reach the voice model spelled (unit); persona rule (prompt test).
  - Done: all red on 0.6.2 (spoken.ts missing, digits reached the model), green after.
- [ ] **T91 Verify and release 0.6.3.** `npm run verify` on the committed tree; version, CHANGELOG, release note, PR.
  - Done: version 0.6.3, CHANGELOG, `docs/qa/release-0.6.3.md`.
  - Done: `npm run verify` PASS on 391e794 (`qa/runs/20261214-120703-391e794/report.md`): checks, typecheck, tests, mutate, build, e2e.
  - Open: the parent merges the PR, restarts the family server and runs the live 聊一聊 smoke test (release note).
