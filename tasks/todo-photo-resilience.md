# Worksheet photo resilience tasks

- [ ] **T141 A full worksheet photo always gets a useful answer**
  - Accept: READ A dense photo keeps readable questions, names omissions, and keeps the independent inventory check (unit); GRADE A dense grade keeps usable items, names omissions, preserves confirmation, and caches a page with model-reported cut-offs (unit); TIME A retry can finish within the client limit, and a hanging provider reaches the server deadline or preserves an earlier partial page (unit); TEXT Photo failures use distinct messages and unknown errors use neutral wording (unit); RECORD A rejected model reply appears once as failed with a safe reason, measured tokens, and its cost (unit); PAGE Both photo pages show progress immediately and return usable questions with the skipped label (ui); REPLAY Reading and grading replay checks pass with zero spend (eval); H1 After release, the parent tries a real full worksheet photo on the iPad (human)
- [ ] After the merge: the parent tries a real full worksheet on the iPad in 拍照读题 and 聊一聊
- [x] P1–P3. Repair teaching fields, preserve usable questions and enforce the inventory. See R344–R345 and the unchanged R146.1 test.
- [x] P4. Keep partial grades and confirmation, reject empty grades and avoid caching incomplete results. See R346.
- [x] P5, P7, P9. Bound both photo calls and the retry, return distinct errors and log safe reply metadata. See R347–R349.
- [x] P6. Stream the two photo routes and handle late errors in the shared browser client. See R350–R351.
- [x] P8. Show immediate and delayed progress and pass omitted labels to the page or voice tutor. See R352–R353 and the two photo-resilience browser cases.
- [x] Run worktree verification and preserve the red and green evidence in `qa/runs/photo-resilience-red/` and `qa/runs/photo-resilience/`.
- [ ] Verify the reviewer's clean commit and obtain independent grading.

## T141 regression probes

Each probe restored the failing behavior in a disposable source copy or temporarily in this worktree. The Playwright probes restored the files after their runs. The inline mutant names are recorded in `qa/runs/t141/green/targeted-mutation.log`.

| Regression | Old behavior restored | Expected failure observed |
|---|---|---|
| G1 | Numeric choices pass through unconverted | The dense Read route loses the choose question. R354.1 killed the mutant. |
| G2 | A bad question throws during whole-page parsing | The exhaustive damaged-position property fails instead of getting the other questions and a skipped label. R354.2 killed the mutant. |
| G3 | Grading strictly parses malformed items | The dense Grade route returns an error instead of the usable sheet. R354.3 killed the mutant. |
| G4 | The client aborts at 45 seconds | Read and Grade reject replies that arrive inside the server budget. R354.4 killed the mutant. |
| G5 | The server waits for the former multi-minute budget | Neither hanging route produces the timeout envelope at 150 seconds. R354.5 killed the mutant. |
| G6 | An unknown error refers to the photo | Neutral wording assertion fails. The original table also had duplicate Read and no-items messages. R354.6 killed the mutant. |
| G7 | A voice notice outranks photo progress | J4 sees the voice notice where it expects 喵老师在看你的作业…. See `qa/runs/t141/red/g7.log`. |
| G8 | A damaged item rejects the whole reading or grade | J11 cannot find its five usable questions and J4 receives zero graded rows. See `qa/runs/t141/red/g8.log`. |
| G9 | Parsed reply failures are written with `ok: true` | The one-row accounting test sees successful rows for rejected replies. R354.9 killed the mutant. |

The merge commit is `106ed298`. The reviewer still owns clean committed verification and independent grading. H1 awaits the parent's iPad try after release.

### P10 cost readers

Costs and the monthly budget sum every ledger row in the window. The call list can filter by status and still returns each row's cost and counts. Trace and Phoenix summaries carry status, reason, cost and token counts independently. Lab totals sum all attempts for the column, including rejected replies. Lab replay uses a stored provider reply even when its application verdict was failed, preserving the metering and retry. The failure reason is a short code. Existing private trace reply data remains available for replay.

### Parser mutation follow-up

The first backend Stryker pass reported 22 new survivors or uncovered mutations around overflow labels and malformed matching groups. The added R355.12 and R355.13 tests and the overflow part-label assertion killed all 22 exact substitutions in source copies. See `qa/runs/t141/green/backend-survivor-probes.log`. The existing optional-text mutant is equivalent for JSON input as documented in `docs/qa/verification.md`.
