# Agent handoff · 拍照读题

**18 December 2026 · Changes required before merge.** Begin with the [verification report](../docs/qa/photo-reading-verification-f26840d.md). It contains nine findings, source links, expected outcomes and a runnable offline reproduction. The highest priority is preventing navigation responses from becoming wrong answers in 学习情况.

## Active work

| Item | State |
|---|---|
| Scope | Repair photo reading, answer checking, help, voice navigation, photo replacement and audio ownership. Preserve calculator authority, first-answer history and protections against guessing on ambiguous work. |
| Checkout | `/Users/snow/orca/workspaces/tutor-app/walleye` on `fix/photo-reading-turns`. No active workers or additional worktrees owned by this review. Leave unrelated checkouts untouched. |
| Reviewed application | `f26840d518563a5d258f0b9250aa522ef5a20228` against `c4ad805`. The handoff is a later documentation-only change. Confirm any newer application changes before relying on line numbers. |
| Sources | [Plan](plan-photo-reading-turns.md) · [Original checklist](todo-photo-reading-turns.md) · [Reading review](../docs/SPEC-reading-review.md) · [Corrections R123–R129](../docs/qa/corrections.md) |
| Ownership | The next implementation agent owns F1–F9 and coverage once assigned. Device verification needs access to the affected iPad. Paid calls, locked baseline edits, protected merges and family server restarts remain owner decisions. |

The four implementation commits are `d41dea0` (answer checking), `7a043cc` (voice), `c6f0a33` (web and audio), and `f26840d` (QA). The verification review and this handoff applied no repairs. Treat the original checklist as a record of implementation claims. Reopen items 1–7 and 9–10 for the failures and evidence gaps below. Item 8 remains unproven on iPad.

## Evidence and decisions

- The earlier clean `npm run verify` on the reviewed SHA passed. Local evidence is in `qa/runs/20261218-043244-f26840d/`. The report summarizes it for agents without that ignored directory. Reading was scripted, voice was unverified and no paid run is needed to reproduce the reported failures.
- The review used parser and relay probes, temporary SQLite, scorer mutations and isolated Chrome. The report's first diagnostic reproduces three failures on synthetic inputs. Preserve the failing outputs before implementing. Do not rely on the checked boxes or green dashboard alone.
- Keep a genuine intermediate teaching check. After teaching ends, offer the next question only when one exists. One affirmative to a completion prompt moves and reads once. A Yes/No exercise still needs grading. Manual Read ends active chat without reopening it. One-question auto playback ends without starting the mic.
- The Lucy question was recorded. Check the word explanation and visible per-question receipt separately from the database. Vocabulary saving remains opt-in. Never use family records as a runtime answer source or commit raw images, transcripts, audio or secrets.

## Resume

From the repository root, first inspect the branch and run the diagnostic in the report's **Offline reproduction** section. The command below prints the exact saved example for review.

```sh
git status -sb
git log -6 --oneline
git diff --stat f26840d..HEAD -- backend shared web qa
sed -n '/^## Offline reproduction/,$p' docs/qa/photo-reading-verification-f26840d.md
```

Work in the following order. Put a failing case and passing controls beside each repair. Use one scoped commit per correction class. Keep the [correction ledger](../docs/qa/corrections.md) and [case registry](../qa/correction-cases.json) bound to executed tests.

1. **F3–F4 · Turn ownership.** Start with a real route or relay plus temporary database. Orange → Yes must advance once with zero misses. Resolve answer, help, clarification, retry, decline and navigation before persistence. Invalidate stale actions on focus change, handle reconnect and reject duplicate or late tools. Test a genuine Yes exercise and a confirmed miss.
2. **F1–F2 · Answer evidence.** Recreate spaced spelling, repeated context blanks, missing letters, dialogue and passage answers with synthetic examples. Reject negated answers, question echoes and unsupported variants. Preserve R76, independent blanks and arithmetic. Include the original bilingual reply, both Do forms, Orange and “Orange 下一题”.
3. **F8–F9 · Closing and help.** Align typed and spoken completion with the displayed order, including rotated starts, single items and last items. Test help mixed with guesses, pronunciation, saving, failed writes, dashboard read-back and a later correction.
4. **F5–F7 · Browser and audio.** Reproduce leaving mid-recognition, returning to a locked uploader, stale cancelled audio and failed playback opening the mic. Cover live and connecting chat, same-tab A → B → A, camera and library, same file, timeout and retry. Verify successful playback once, no stale audio, and closed mic tracks after interruption.
5. **Coverage across all steps.** Apply the report's scorer counterexamples and extend J11 through the real reading kit. Check the actual image payload and the spoken target. Keep synthetic fixtures readable. Compare identical speech with the mic off, on and stopped on the affected iPad Safari. Confirm volume, clipping, interruption and restoration before closing item 8.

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
