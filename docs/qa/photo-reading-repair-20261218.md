# Photo-reading repair verification · 18 December 2026

This follows the [190256f review](photo-reading-verification-190256f.md). The prior session stopped while preparing regression tests and left no source changes at `c399abc`. Repairs were built in isolated owned checkouts and integrated on `fix/photo-reading-turns`.

## Repairs and evidence

| Finding | Safeguard and executed evidence |
|---|---|
| F1 | Checked auxiliary constructors distinguish `Yes, ____` → `I do` from `Yes, I ____` → `do`. Text, voice and answer-tool entry points tested, public metadata stripped. Extraction prompt separates repeated spelling clues from independent blanks. New s20 generated photo adds the two-word case without changing locked provider baselines. |
| F2 | Keys bind to the requested person and predicate. Contradictory auxiliaries, partial answer sets and unsupported source shapes remain unresolved. Complete answers and supported short predicates pass. Generated name/order/wrong-key controls and five detected guard mutations supplement examples. Real SQLite tests prove contradictory keys cannot write false misses. |
| F3/F4 | Current pending action owns continuation; prior prose cannot authorize navigation. Polite confirmations advance once, reread preserves focus and history, help replaces the previous invitation. Real route tests verify one audio start and full rows including repeat counts. Three additional J11 cases verify actual speaker-bound playback starts at 1280/390 px. |
| F8 | The server owns final typed completion from the checked verdict, with zero provider calls. This strengthens the at-most-one-call requirement and prevents arbitrary provider prose from reopening the lesson. Intermediate teaching still calls the provider and keeps its question. Final, rotated and single items tested; J11 keeps original first-miss history while asserting final completion separately. |
| Evaluation | Expected transitions are independent of observations. Missing, duplicate, reversed, reordered and extra moves fail. All five scripted reading groups include the new answer/turn counterexamples. The fake voice cancellation contract now has a failing-first regression, so browser playback evidence is meaningful. |

R137–R145 in `docs/qa/corrections.md` bind exact cases in `qa/correction-cases.json`. The implementation uses checked constructors and the existing turn-state owner; tests supplement those boundaries. Prose alone closes none of these findings.

## Reproduction and verification artifacts

- Baseline diagnostics and red/green tests: `qa/runs/photo-reading-resume/`, including `before.txt`, `after.txt`, `f8-prompt-baseline-red.txt`, `scorer-red.txt`, `repair-eval-red.txt`, `answers/`, `turns/`.
- Browser F3/F4 red/green: `/Users/snow/Work/agent/tutor-reading-browser/output/playwright/actions-red-final/` and `actions-green/`; raw status/logs in that worktree's `qa/runs/`.
- Final typed completion and history: `output/playwright/reading-completion-green/`, `output/playwright/reading-completion-history-green/`.
- Initial integrated full run at `c1a9ea8`: `qa/runs/20261218-072452-c1a9ea8/report.md`. Checks, types, 2,117 tests, replay, mutation and build passed; one legacy J11 caption assertion failed. The failure is retained. The corrected J11 history case then passed on desktop and phone.
- Mutation: full shared/backend/QA runs passed (93.75%, 90.99%, 91.46% in the focused integrated run). Their mutated production files were unchanged by this repair. Existing survivors remain in the runner reports; new answer guards also have five targeted killed mutations, plus three follow-up mutations for the independent findings.
- Independent review of `c1a9ea8`: `qa/runs/photo-reading-independent/REVIEW.md`, with 204 fresh tests and executable SQLite/voice/tool probes. It found residual negated/partial-predicate keys and invitation variants; those findings prompted the final checked-relation and deterministic-completion changes (R142/R143). The first two review attempts could not read their delegated request; the successful reviewer read a plaintext request in a fresh context.
- Follow-up red/green evidence: `negated-key-red.txt`, `predicate-key-red.txt`, `relation-fragment-red.txt`, `terminal-owner-red.txt`, and corresponding green logs under `qa/runs/photo-reading-resume/`. Three additional targeted guard mutations now fail the tests. An initial negation-removal mutant survived because whole-relation matching also rejected those examples; a whole-negated-key case closed that gap. Both attempts remain recorded.
- The `4e27748` full run passed all stages (2,120 unit tests, 33 browser cases) at `qa/runs/20261218-074500-4e27748/`. Independent review still found a compound-adjunct counterexample: truncating “before dinner and brushes … after dinner” trusted the wrong action. R144 now conservatively leaves compound adjuncts unresolved, with red/green shared, actual SQLite and eval coverage plus a detected mutation. That earlier green run is retained and does not prove the subsequent repair.
- Final full status: `qa/runs/latest` contains the full-run directory; inspect its `report.json`, `report.md`, `corrections.json` and five-group `reading.json`. Require `sha` to match the candidate, `dirty: false`, every step passing and no correction membership gaps. A failed or missing record does not establish closure.
- Final fresh read-only review: `qa/runs/photo-reading-independent-final-pass/REVIEW.md`, bound to the committed candidate. A missing or NOT MET review remains open; this is independent local review, not an authenticated signed release grade.

## Unproven stages

- Physical affected iPad: fixed-setting read/talk loudness with microphone off/on/stopped, clipping, interruption, audio-session restoration, camera/library selection, same-file retry and hide/resume. Chrome viewport checks do not establish Safari/device behavior.
- Paid vision and realtime voice: no approved budget, no calls made. s20 is scripted extraction coverage, not a live vision-recognition result. Existing grading replay covers its recorded cases only.
- Hosted CI, authenticated signed grade, protected merge, deployment and family-service restart: not performed. Independent local review is separate from an authenticated release grade.

The `2b0db34` run also passed full verification (2,121 tests, 33 browser cases), but fresh review found generic preposition trimming dropped required phrasal-verb complements. R145 preserves prepositions and only strips a trailing explicit mealtime qualifier. Unsupported location-qualified keys remain unresolved. Fresh phrasal red/green cases, real storage controls and eval injection cover this repair. Prior review remains at `qa/runs/photo-reading-independent-closure/REVIEW.md`; final candidate review uses the final-pass directory above.
