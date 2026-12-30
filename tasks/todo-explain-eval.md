# T148 Written-explanation eval: does it use the right note, and is it good?

Spec: [SPEC-explain-eval](../docs/SPEC-explain-eval.md), approved by the parent on 2026-12-28 with the wording of both cards.

- [x] **T148 Written-explanation eval and K-note / E-mistake cards**
  - Accept: CASES 20 questions with the counts of section 2 and each telling note's sign absent from the fixed rules (unit); PATH the eval sends exactly the prompts the app sends for the same sheet, notes and profile (unit); CHECK each check of section 4 has a reply that passes it and one that fails it (unit); HINT the app drops a hint that gives the answer from explanations (unit); SPEND no call without `ALLOW_SPEND=1` and a budget, stopping before the budget is passed (unit); REPLAY the committed recording passes checks 1 to 4 (eval); CARDS the parent approved K-note and E-mistake (human).
- [x] Extract `explainSheet` and verify byte-for-byte parity with `POST /api/explain` (R374.1)
- [x] Add approved `K-note` and `E-mistake` 1.0 rubric cards with pinned fingerprints (R374.2, R374.3)
- [x] Author 20 made-up questions on 5 sheets of 4 matching spec section 2 counts (R374.4–R374.7)
- [x] Implement pure section 4 checks, `explainSheet` runner/replayer with prompt digests, report, spend guard and CLI (R374.8–R374.17)
- [x] Add `eval:rubric --from` support for T148 recordings (`K-note`, `E-mistake`, `E-method`, `G-start`) (R374.18–R374.20)
- [x] The app drops a hint that gives the answer from explanations too; no case uses its answer as the note's sign (R374.21, R374.22)
- [x] Parent live recording of 2026-12-29 (`qa/evals/explain/replies.json`, ¥0.18), registered in `OFFLINE`; its two problems accepted by the parent in `qa/evals/explain/accepted.json` (R374.23–R374.25)
- [ ] Parent and second-reader sheets for `K-note` and `E-mistake`

Follow-ups, fixed after the finish-first tasks:

- [ ] When the model skips a question of the sheet, ask once more for that question only (en4 of the recording had no explanation, the page then says it could not explain)
- [ ] The hint check counts an answer that is only part of another word (小 in 大小) as given away
- [ ] The app's hint filter does not catch a Chinese word that is itself the answer
- [ ] Telling notes: only 4 of 9 explanations show the note's sign (mz1, mz2, mz3, mz6, mz8 do not); the K-note labels decide whether this is weak

From the Codex review of 2026-12-29 (none changes what she sees):

- [ ] note-pick accepts an extra, unrelated note beside the right one
- [ ] calc-or-empty does not read a false calculation written in words (13 减 8 是 6)
- [ ] The Markdown report and the rubric sheets show only the Chinese text of an English explanation; the JSON report has both
- [ ] A recording with a missing picker reply replays as keyword retrieval instead of failing; the proof counts 20 passing rows without looking for the recording
- [ ] No test sees a change the eval's runner makes to the prompt input (her answer left out)

From the grade of 30 December 2026, deferred by the parent (merged as #67):

- [ ] An English hint that names the answer in single quotes or in another sentence still reaches her: `Choose 'is'.`, `She goes with is.`, `Don't use are. Use is.` The eval shares the filter, so it misses them too (`shared/src/hint-blank.ts`)
- [ ] A good English hint with “an” as an ordinary word is dropped: `What is an example of a vowel sound?` for “This is ___ orange.”
- [ ] A live call whose reply has no usage counts as ¥0, so the budget does not see it (`qa/src/evals/teach/spend.ts`)
- [ ] No test fails when the eval reports every note sign as missing
