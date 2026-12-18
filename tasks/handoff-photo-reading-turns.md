# Agent handoff · 拍照读题

**18 December 2026 · Repairs implemented; closure follows candidate-bound evidence.** The [repair report](../docs/qa/photo-reading-repair-20261218.md) records current work. The [190256f review](../docs/qa/photo-reading-verification-190256f.md) remains the failure specification.

## Active work

- F3/F4, F1/F2, F8 and evaluation repairs have been integrated on `fix/photo-reading-turns`. Validate the latest matching-SHA full report and final independent review before treating the local work as complete. Original reviewed application: `190256f0a27497a0dbb0d1c486826bd909503410`. No worker writes the integrated checkout.
- Start from the repository root. Check for application changes since review. Preserve unrelated worktrees and local edits.
- Use the [plan](plan-photo-reading-turns.md), [reading review](../docs/SPEC-reading-review.md) and [correction ledger](../docs/qa/corrections.md). The [original checklist](todo-photo-reading-turns.md) records earlier implementation claims.

## Evidence and decisions

The archived full suite passed at the reviewed SHA. The review separately reran 169 focused tests, nine J11 browser tests and all five scripted reading groups. Additional probes reproduced the remaining failures. The [report](../docs/qa/photo-reading-verification-190256f.md#evidence-and-limits) lists local artifact paths. Keep F5–F7 and F9 as regression controls.

Use synthetic examples and temporary SQLite. Keep answer metadata server-side, calculator authority intact, first-answer history stable and vocabulary saving opt-in. Do not commit family data or use usage logs as an answer bank. Paid calls, locked baseline changes, protected merges and family service restarts require owner authorization.

## Resume

```sh
git status -sb
git log -6 --oneline
git diff --stat 190256f..HEAD -- backend shared web qa
```

Run the [offline example](../docs/qa/photo-reading-verification-190256f.md#offline-reproduction). Save failing evidence before each repair. Each issue in the report includes its pass conditions.

1. **F3 and F4.** Exercise the real voice route and database. Resolve navigation, reread and help before grading. Replace stale prompts. Assert the active question, one audio start, attempt contents and repeat counts after each turn.
2. **F1 and F2.** Cover both dialogue blanks separately. Reject incomplete sets and contradictory keys. Keep the spaced spelling and legitimate short-answer controls.
3. **F8.** Align typed and spoken endings for single, rotated and final questions. Preserve intermediate teaching checks.
4. **Evaluation.** Define the expected transitions independently. Prove the scorer fails on a duplicate replacing a required move. Extend J11 and synthetic cases alongside the repairs. Bind the regression checks to the [case registry](../qa/correction-cases.json) and ledger.
5. **Device and live checks.** Follow the [outstanding evidence list](../HANDOFF.md#still-unverified). Record what was measured and leave unavailable evidence unproven.

### Verification sequence

Use Node 24, the existing workspace dependencies and the repository's fake-provider server. Read `CLAUDE.md` and the `verify-tutor` skill before browser runs. Do not point tests at the family server. Save browser evidence under `output/playwright/` and retain the runner's `qa/runs/` reports.

```sh
npm test -w shared -- reading-check
npm test -w backend -- reading relay learning
npm test -w web -- reader player pcm connection
npm test -w qa -- reading synthetic-set
npm run check:fast
npm run eval -- reading
npm run eval -- grading
npm run verify:e2e -- --grep 'J11'
```

Refresh `npm run feature-map` when changing the journey map. Run `npm test` and `npm run typecheck` before implementation commits. Run `npm run mutate` for guard changes and `npm run verify` on the final clean committed revision. Inspect all five reading groups and J3, J4, J11, J12 and J18. Record the exact SHA, failures before repair, passing controls and new artifact paths. Report independent review, hosted CI, paid live behavior and device checks separately. Keep any unmeasured item marked **UNPROVEN**.

## Resumed repair · 18 December 2026

Accepted scope remains the findings and pass conditions in the 190256f report. Current base is `c399abc`; prior session left a clean tree. No new product decision is required.

| Owner | Checkout / branch | Responsibility |
|---|---|---|
| root | walleye / fix/photo-reading-turns | F8, eval scorer/cases, integration, ledger, browser proof and final verification |
| answer_evidence | ~/Work/agent/tutor-reading-answers / fix/photo-reading-answer-evidence | F1/F2 shared answer validation and parser regressions |
| pending_actions | ~/Work/agent/tutor-reading-turns / fix/photo-reading-pending-actions | F3/F4 voice pending actions, real route/storage/audio regressions |

Git commits and cherry-picks are serialized by root. Each worker edits only its registered checkout.

Stage policy: **quick required** (`check:fast`); **full required** (clean committed `verify`); **deep required** (mutation plus bounded turn-state and variable-answer regressions); **replay required** (all five reading groups and grading replay); **live pending-authority** (paid provider budget, affected physical iPad unavailable); **hosted excluded** from this local repair; **release excluded** (no merge/deploy requested). Fresh read-only review is required at the integrated candidate.

- [x] Reproduce and repair F3/F4, preserving storage and audio controls.
- [x] Reproduce and repair F1/F2, preserving calculator and unresolved-question safeguards.
- [x] Reproduce and repair F8 without weakening intermediate teaching.
- [x] Independently expected movement evidence, synthetic eval counterexamples and J11 audio/storage assertions.
- New regression cases are bound to R137–R145. Full verification and independent review status are read from the exact-candidate artifacts specified in HANDOFF.md; device/live gaps remain explicit.

Final-completion decision: a checked correct final answer uses server-owned completion prose and makes zero provider calls. This closes the invitation class structurally and satisfies the at-most-one-call efficiency requirement. Intermediate teaching remains provider-backed.

## Publication registration

- [ ] **T104 Photo-reading repair publication** · Existing accepted F1–F9 and evaluation scope; binds the full branch from c4ad805, not only the registration commit. Proof: `qa/evidence/T104.yaml`; required identities/types: `tasks/acceptance.yaml`.
  - Accept: complete answer evidence, prompt-owned actions, final completion and scorer safeguards (unit); real desktop/phone audio, history and replacement controls (ui); all offline suites (eval); fresh candidate-bound independent assessment (review); owner authorization of publication and verification changes (human).
  - Verify: reproduce publication task lookup failure, validate registry/evidence correspondence, run full verification on the committed candidate, run `verify:done -- T104`, and generate an unsigned request with the configured builder identity. A request is not a signed grade.
  - Stage policy: quick/full/deep/replay required using native full verification; live pending approved budget/device access; hosted pending publication; release/merge authorized but gated on trusted signed grade and hosted checks. No deployment or service restart authorized.
  - Owner instructed "ship pr and merge to main", then explicitly requested fixing task registration. Preserve this authorization; do not ask for it again. Trusted signing is a separate unresolved requirement.
