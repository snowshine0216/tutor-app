# T108 Original figure in 学习情况: todo

Plan: [plan-figure-history.md](plan-figure-history.md). Criteria: `tasks/acceptance.yaml` T108 (C1, C2, C3, H1; the spec may
still revise them). Status: paused behind `FIGURES_ENABLED` (default off). No implementation resumes before the spec is accepted.
`qa/evidence/T108.yaml` is created with the spec, not before.

- [ ] **S0 Design spec** (`docs/SPEC-figure-history.md`). Settle, in this order: recognition generation versus photo identity;
  occurrence id carried end to end and required on recorded worksheets; non-destructive GET with an explicit repair path;
  refresh preserving verified crops; full image decode validation without new dependencies; cleanup retry records; `n` column
  semantics (see the plan). Parent reviews and accepts.
- [ ] **S1 Criteria and evidence.** Confirm or revise C1 to C3 and H1 in `tasks/acceptance.yaml`; create `qa/evidence/T108.yaml`.
- [ ] **C1 Extract and attach contracts** (unit). Open: #3, #6, #7, N2, N3, N4 (N5, the deferred listen start, stays with T107 fix A).
  - [ ] Red tests for #3, #6, #7, N2, N3, N4 from the plan's failure scenarios.
  - [ ] Group by occurrence id everywhere (N2); require it on recorded worksheets (N4).
  - [ ] Recognition generation through staging, save, reconcile and browser slots (N3, #7).
- [ ] **C2 Persistence, identity, migration** (unit). Open: #8, #9, #12, #13, N6, N7, N9, N10, N17.
  - [ ] Red tests for each scenario in the plan.
  - [ ] One supersession relation for history, revocation and refresh (N6, #8, N17).
  - [ ] Image validation by bounded decode or a fully validated subset (N7, #9).
  - [ ] Cleanup retry records (N9, #12).
  - [ ] Non-destructive reads plus an explicit repair path (N10, #13).
  - [ ] Any schema change is a new migration (13 or later); migrations 9 to 12 are never edited.
- [ ] **C3 Display** (ui). Open: N11 (a browser-only image failure needs a retry and an attach control). J14 `figure-history`
  runs on a private server with the flag on; keep it green and add the N11 retry step.
- [ ] **FLAG Keep inert.** `backend/src/figures/flag-off.test.ts`, `web/src/figure/flag-off.test.tsx`,
  `web/src/talk/grade-for-tool-off.test.ts` and `J1 figures-off` stay green on every T108 commit; turning the flag on for the
  family is the parent's decision (back up the database first).
- [ ] **REPLAY** Free offline replays (`npm run eval -- grading --set synthetic --mode replay`,
  `npm run eval -- reading --mode scripted`) clean with the flag off and with it on (the scripted figure groups).
- [ ] **H1 Parent review.** Spec accepted; implementation reviewed independently before the flag is ever enabled.
