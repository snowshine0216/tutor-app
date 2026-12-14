# Tasks: v0.6.2 (spec `docs/SPEC-v0.6.2.md`)

- [x] **T82 Regrade results land on their own item (G1b, D53, R64).** `i` in regrade input/result, merge by `i`, part and options sent.
  - Accept: two edited items with the same `n` get their own results (unit, web/src/check/view.test.ts); prompt asks to echo `i` (prompt test); route accepts `i`, `part`, `options` (unit).
- [x] **T83 A ticked choice is one choice (G1a, D54 D55, R65).** Prompt rule; `shared/src/choice.ts` via `verifyItem`.
  - Done: mutation shared 94.51 % (choice 99.15 %, match 100 %), one equivalent survivor explained in `docs/qa/verification.md`.
  - Accept: key "shū shu" with options [sū, shū] → key shū and her shū right; reading "sū shū" → suspect, not ✗; labels ② / B; multi-choice ①②⑤ untouched (unit). Prompt test. `npm run mutate` survivors handled.
- [x] **T84 Unlettered 连一连 (G2, D56, R66).** `matchingItems` text keys, `verifyMatch` text keys, prompt rule, skill by subject.
  - Accept: the G2 reply shape → four rows right, no "连线看不清" (unit); unknown text → 连线看不清 (unit); lettered sections unchanged (existing tests). Prompt test.
- [x] **T85 Character boxes of one blank are one item (G3, D57, R67).** Prompt rule.
  - Accept: prompt test; free replay `npm run eval -- grading` unchanged (2026-12-14: synthetic replay `eval:compare` PASS; real-set
    replay from the Lab is report-only and has no option or matching replies, so this release cannot move it).
  - Open (parent's budget): a live run that records s13–s15 and re-grades the two original photos.
- [x] **T86 Synthetic look-alikes s13–s15.** `make-set.py` cases with a drawn tick, 田字格 boxes and drawn lines; tags `tick`, `char-boxes`, `matching`.
  - Accept: `qa/src/evals/synthetic-set.test.ts` (deterministic bytes, valid truth, new kinds covered). Originals copied into `qa/evals/private/grading/` (ignored). Live recording waits for the parent.
- [x] **T88 A 连线 row is graded once (R68).** Live eval 2026-12-14 (`qa/runs/20261214-113033-6bb9486-eval-grading-synthetic-live`, ¥0.16): s15 repeat #0 listed the rows in items too. `withoutMatchingCopies` drops an item naming a row's left phrase with the same endpoint.
  - Accept: the s15 #0 shape → 4 rows, not 8; another answer or another section stays (unit). Replay of the live replies: extras 6 → 2 (the 2 left are s14's one-blank item named by the model, a scoring pairing, its reading right).
- [ ] **T87 Verify and release 0.6.2.** `npm run verify` on the committed tree; version, CHANGELOG, release note, PR.
  - Done: `npm run verify` PASS on 989a7f2 (`qa/runs/20261214-112200-989a7f2/report.md`): 1811 tests, mutate, 17 journeys.
  - Live: Qwen (6bb9486, ¥0.16) and DeepSeek (b009e72, ¥0.24) 15 sheets × 3, both 99.0 %, 0 silent misreads, 0 wrong marks;
    the parent asked to rebaseline and release (2026-12-14). Version 0.6.2, CHANGELOG, `docs/qa/release-0.6.2.md`.
  - Open: the parent commits the baselines (guard G2), then verify on that head, PR, the parent's merge and server restart.
