# Agent handoff · 拍照读题

**18 December 2026 · Changes required before merge.** The [current verification report](../docs/qa/photo-reading-verification-190256f.md) supersedes the original checklist and earlier review for issue status.

## Active work

- The next agent owns F3, F4, F1, F2, F8 and the evaluation gaps on `fix/photo-reading-turns`. The reviewed application is `190256f0a27497a0dbb0d1c486826bd909503410`. This handoff changes documentation only. No implementation worker remains active from this review.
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
