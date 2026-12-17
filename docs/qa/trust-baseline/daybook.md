# A02 · Daybook capability inventory

**Reproduced** · Daybook revision `a8fe744` in a disposable worktree, copied installed dependencies, Node 24.19.0, system Chrome, no project environment file or provider keys. Ran `E2E_LIVE=0 npm run verify` with an isolated data directory and port. Local evidence is under `~/Work/qa-runs/trust-32a4f01/20261217T045103Z/`. No new grade requested.

## Browser and task evidence

**Proven for offline replay** · 695 unit tests passed with zero skips. All 21 mapped journeys matched the recipe index, recipe files, Playwright specs and results, including J10b and J12b. No orphan IDs in these sets. Both this run and the signed historical run had 275 passing named checks and zero skipped, flaky or unexpected browser results. Fresh run contained 81 screenshots. Each row identifies the owning workflow. Its expected outcomes live in Daybook's `verification/feature-map.md` and its executable checks under `verification/journeys/`.

| Journey | Workflow | Mapped task | Checks | PNGs |
|---|---|---|---:|---:|
| J0 | Schedule and defer | T0 | 5 | 4 |
| J1 | Recover saved tasks | T1 | 6 | 2 |
| J2 | Turn goals into pursuits | T4 | 15 | 6 |
| J3 | Arrange a week | T5 | 18 | 3 |
| J4 | Capture and find notes | T11, T13 | 16 | 5 |
| J5 | Review Coach proposals | T12 | 19 | 5 |
| J6 | Review progress | T13 | 33 | 4 |
| J7 | Use daily briefs and weekly check-ins | T14 | 24 | 6 |
| J8 | Compare pace across views | T14 | 7 | 3 |
| J9 | Control preferences and privacy | T16 | 13 | 3 |
| J10 | Edit proposed blocks | T6 | 12 | 3 |
| J10b | Edit a narrow week by keyboard | T6 | 10 | 3 |
| J11 | Preserve a pinned block | T6 | 11 | 3 |
| J12 | Break down a roadmap | T7 | 14 | 5 |
| J12b | Keep original roadmap constraints | T7 re-grade | 16 | 3 |
| J13 | Transfer a plan | T8 | 13 | 5 |
| J14 | Inspect and label model calls | T9 | 8 | 2 |
| J15 | Schedule minutes and repeat tasks | V2-1, V2-4 | 10 | 3 |
| J16 | Schedule recurring work in free time | V2-2, V2-3, C7 | 16 | 5 |
| J17 | Browse the month | VFY | 3 | 4 |
| J18 | Reflect and recall | VFY | 6 | 4 |

The 11 visible views are Day (J0), Week (J3), Month (J17), Plan (J10), Goals (J2/J8), Coach (J5), Notebook (J4), Overview (J6), Review (J18), Traces (J14) and Settings (J9). Each has a representative workflow. Individual actions and every possible data state remain **partial**.

**Verified visually and by execution** · J7's 24 checks include width and 20:00 title containment in both tabs. `J7/two-tabs-390.png` shows the long title clipped to its card above 21:00. J17's three logged checks cover persisted time, the same record opening in Day and browser errors. Full grid visibility is a separate Playwright assertion. `J17/03-month-narrow.png` contains the entire calendar at 390 × 844. Neither a PNG count nor the three logged checks alone establish that.

## Grade provenance and gaps

- Validated the existing Ed25519 signature in `verification/verdicts/GATE.md` using the local public key and the repository's `signedBody` and `gradeDetails` functions. Grade-only commit `2310de6` has implementation parent `6d8b7e9` and names run `20261217T021936Z`. The merge has the same tree as the grade commit. The fresh run is unsigned. Hosted key identity, ongoing remote protection and live provider behavior are **unknown** here.
- The 25 plan rows comprise T0–T17, V2-1–V2-5, VFY and GATE. Only GATE carries the current signature marker among 21 verdict files. V2 has a grouped verdict. T2, T3, T10, T15, T17, V2-5 and GATE have no direct journey task column. They concern infrastructure, validation, evaluation or final review. Require appropriate evidence types instead of inventing browser requirements.
- **Partial** · The current grade parser checks the rows supplied and all journey paths. It lacks a complete expected set of criterion IDs. Signed coverage of every criterion cannot be inferred. See C01–C02 in the implementation checklist.
- Five evaluation suites cover intake, breakdown, schedule, coach and summary. The unit run checks graders and locked gold. Live cross-model quality, cost and calibration were not reevaluated.

## Correction coverage

The following are observed links to passing tests or workflows. The ledger has no automatic execution join, so each link remains **partial** until C02.

| Corrections | Owner and observable invariant | Evidence in the run |
|---|---|---|
| C1, C2 | `scripts/rules.mjs` keeps specs and tasks in their folders and the agent entry point short | Rule checks plus both named regression tests |
| C3, C4 | Eval graders accept documented alternative readings and require binary judgments | Intake alternatives, gold lock and canonical C4 tests |
| C5 | Coach respects unrelated tasks and deletion boundaries, time fixtures are reproducible | Coach grader tests, locked gold and UTC unit run. All individual gold cases lack a fresh live grade. |
| C6 | Minutes, recurrence, free time and copy retain their meaning | J15/J16 and seeded scheduler tests |
| C7 | Saved free-time ranges remain editable | Named C7 view test and J16 |
| C8 | Map, recipes and journeys agree, closure needs a matching grade | `tests/scripts/completion.test.mjs` and historical GATE signature |
