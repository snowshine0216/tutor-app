# T148 Written-explanation eval: does it use the right note, and is it good?

Spec: [SPEC-explain-eval](../docs/SPEC-explain-eval.md), approved by the parent on 2026-12-28 with the wording of both cards.

- [ ] **T148 Written-explanation eval and K-note / E-mistake cards**
  - Accept: CASES 20 questions with the counts of section 2 and each telling note's sign absent from the fixed rules (unit); PATH the eval sends exactly the prompts the app sends for the same sheet, notes and profile (unit); CHECK each check of section 4 has a reply that passes it and one that fails it (unit); HINT the app drops a hint that gives the answer from explanations (unit); SPEND no call without `ALLOW_SPEND=1` and a budget, stopping before the budget is passed (unit); REPLAY the committed recording passes checks 1 to 4 (eval); CARDS the parent approved K-note and E-mistake (human).
- [x] Extract `explainSheet` and verify byte-for-byte parity with `POST /api/explain` (R374.1)
- [x] Add approved `K-note` and `E-mistake` 1.0 rubric cards with pinned fingerprints (R374.2, R374.3)
- [x] Author 20 made-up questions on 5 sheets of 4 matching spec section 2 counts (R374.4–R374.7)
- [x] Implement pure section 4 checks, `explainSheet` runner/replayer with prompt digests, report, spend guard and CLI (R374.8–R374.17)
- [x] Add `eval:rubric --from` support for T148 recordings (`K-note`, `E-mistake`, `E-method`, `G-start`) (R374.18–R374.20)
- [x] The app drops a hint that gives the answer from explanations too; no case uses its answer as the note's sign (R374.21, R374.22)
- [ ] Parent live recording (`qa/evals/explain/replies.json`) and register `explain` in `OFFLINE` (`qa/src/proof-coverage.ts`)
- [ ] Parent and second-reader sheets for `K-note` and `E-mistake`
