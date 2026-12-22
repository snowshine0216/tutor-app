# T109 Code guards: todo

Spec: [SPEC-code-guards.md](../docs/SPEC-code-guards.md). Criteria: `tasks/acceptance.yaml` T109.
Implementation by Sonnet 5.6 subagents; Claude orchestrates and reviews, so that review is not an independent grade.

- [ ] **T109 Code guards replace the ledger** · See `qa/evidence/T109.yaml` for evidence bindings.
  - Accept: EXTRACT, BASE, PARITY, NOLEDGER, PROOF, MUTANT and BASH as defined in section 7 of the spec (unit); H1 approval of
    D1–D8, the frozen ledger and the C3 exception (human). Outcomes are fixed by the spec, not by the evidence file.
- [x] **G1 Guard modules.** Extract, compare and prove as pure functions.
- [x] **G2 Bash guard gaps.** Variables across segments and recursive destroyers on parents of the data folder.
- [x] **G3 Migration and parity.** Annotate every bound test and check; compare with the base ledger.
- [x] **G4 Consumers.** C5, C8, S4, verify, grading, review context, context resolver, `npm run guards`.
- [x] **G5 Acceptance.** Disposable repository without a ledger; R111 mutations.
- [ ] **Evidence.** `qa/evidence/T109.yaml`, one full `npm run verify`, `npm run verify:done -- T109`.
- [ ] **G6 Cutover (separate PR, waits for the parent).** Needs the shared runner to accept code guards and an S4 commit.
