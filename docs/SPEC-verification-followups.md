# Verification pilot follow-ups · Structural design

Status: **approved by the parent on 22 December 2026**: Q1–Q7 accepted as recommended (section 9). M13 is revised: the
`min` rule replaces the baseline tightening, so `qa/code-limits.txt` never needs editing after a merge.

This note designs the fixes for the twelve findings (M1–M12) from the round-3 Codex review of T107 (candidate `e48dba4`,
merged in PR #25 as `cdea422`). The [pilot plan](../tasks/plan-verification-pilot.md) and the
[guards plan](../tasks/plan-verification-guards.md) set the context. The
[T107 handoff](handoffs/2026-12-22T0330-t107-verification-pilot.md) has the state and the evidence.
The findings group into six clusters. Each cluster removes the cause instead of adding one more test for one more
counterexample. Findings were patched one at a time in rounds 1–3, and each patch revealed the next counterexample.
M13 was found while writing this note. It is not from the review, and it is the only finding that is red on main today.

| Cluster | Findings | T107 criterion | Who sees it with the flag off |
| --- | --- | --- | --- |
| 1 Manual-review provenance | M1 (P1) | B2 | Family: 错题本 status. Already on main before T107 (see 1.1) |
| 2 Guard path model | M2 (P1), M12 (nit) | CTX2 | Agents only |
| 3 Delivery acknowledgement | M3 (P1) | CTX2 | Agents only |
| 4 Figure flag inertness | M4 (P1), M6, M10, M11 (P2) | FLAG | Family: M10 and M11. M4 is latent until the flag was once on |
| 5 Listen gate ordering | M5 (P2) | A2 | Family: rare extra mic start |
| 6 QA tooling trust | M7, M8, M9 (P2), **M13 (P1, main is red)** | none (review N15/N16) | Agents: every new branch fails `verify:checks` |

---

## 1. Manual-review provenance (M1)

### 1.1 Problem and evidence

Replaying wrong → 记为待复习题 → wrong (in a new lesson) in SQLite returns receipts `wrong, review, wrong`. The only row ends
with `err=wrong, failCount=2`, so the manual review is gone. The test oracle in `reading-model.test.ts` accepts the first
discrepancy. The first event order (manual → wrong) was fixed in round 2 (N1).

**The bug predates T107.** At `1d8c863` (main before T107), the review branch was the same:
`err: session.right || !session.student ? 'review' : session.err`. Refresh was `prior.student ? prior.err : …`, so the
same sequence lost the review there too. T107 narrowed the loss but did not remove it.

### 1.2 Root cause

`attempts.err` holds two facts in one string: *what kind of mistake* (`wrong`, `blank`, `help`) and *the parent or child
asked for review* (`review`). Each branch of `decideReadingAttempt` (`backend/src/memory/reading-decision.ts:21`) must
choose one of the two facts, and five of its six branches have a different precedence rule. Every fix so far added one more
special case (`refreshedErr`, the N1 fill rule).

### 1.3 Design

- **Storage.** Migration 13 adds a side table, following the pattern of `attempt_stats` and `attempt_originals`:
  `CREATE TABLE IF NOT EXISTS attempt_reviews (attempt_id INTEGER PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE, at TEXT NOT NULL)`.
  The migration is additive only, with no `ALTER`. The flag never changes existing `attempts` columns.
- **Decision is pure and two-part.** `decideReadingAttempt` returns
  `{ action, outcome: 'wrong' | 'blank' | 'help' | 'right', manual: boolean }`. Two independent rules decide it:
  - **outcome**: the existing first-answer rules, with every `'review'` special case deleted;
  - **manual** is monotone. It is true if this event is a review, or if the session or the prior row is already manual.
    It is never cleared by an answer, help or a later lesson.
- **One projection writes `err`.** `storedErr(outcome, manual) = manual ? 'review' : outcome`. The dashboard, history,
  summary and the free-text editor keep reading `err` unchanged, so no UI or feature-map change is needed. Decisions read
  `attempt_reviews`, never `err === 'review'`.
- **Receipts.** `receiptOf` (`backend/src/memory/reading.ts:97`) derives `review` from `manual`, not from the stored string.

### 1.4 Alternatives considered

- **More precedence branches in `err`.** Rejected: that is what rounds 1–3 did.
- **`ALTER TABLE attempts ADD COLUMN manual_review`.** It works in SQLite. Rejected because migrations 9–12 set the
  additive-table precedent, and a side table can be dropped cleanly if the parent rejects the change.
- **Stop writing `err='review'` and show the flag separately.** This is cleaner, but it changes what the parent sees on the
  dashboard and needs a UI and feature-map change. It is deferred.

### 1.5 Test plan (red first)

1. A red test for the M1 sequence: wrong → review → wrong in lesson 2. It expects the row to stay `review` and
   `failCount=2`. It must fail on `cdea422`.
2. **Exhaustive model test, with no new dependency.** It covers every event sequence of length ≤ 4 over
   `{right, wrong, help, review, newLesson}` (625 sequences) against the real SQLite store. The **oracle** is a separate
   20-line model: `manual = any review so far`, and `outcome` comes from a lookup table written out by hand, not imported
   from production.
3. A migration test: replay from v12 with existing rows, migrate twice, and check `foreign_key_check` is empty.
4. Run `npm run mutate` on `reading-decision.ts`. Every survivor gets a test or a reason in `docs/qa/verification.md`.

### 1.6 Acceptance (binary)

- **P1a:** Yes if, for every one of the 625 sequences, the stored `err` and the receipts match the independent model.
- **P1b:** Yes if the M1 sequence test fails on `cdea422` and passes on the candidate.
- **P1c:** Yes if migration 13 applied twice to a v12 database keeps every original row and `foreign_key_check` is empty.

---

## 2. Guard path model (M2, M12)

### 2.1 Problem and evidence

- **M2.** `inspectPath` (`qa/src/paths.ts:48`) computes `logical = resolve(base, p)`. This normalizes `..` *before* any
  symlink is followed. With `link → backend/data/subdir`, the path `link/../x` really is `backend/data/x`. The guard
  normalized it to `x` and allowed the write.
- **M12.** G1 is `/backend\/data/i.test(p)` (`qa/src/guard.ts:11`), an unanchored substring match. It denies
  `backend/database.ts`.
- **Related.** The staged guard (`pathFinding`, `guard.ts:110`) uses its own `startsWith('backend/data/')`, which is
  case-sensitive. That gives two matchers for one rule.

### 2.2 Root cause

Paths travel as plain strings. Any function can turn a string into a "canonical" path in its own way, and each rule
matches with its own regex. Nothing forces classification to see the target the filesystem will actually write.

### 2.3 Design

- **`resolveTarget(raw, base, root): CanonicalTarget`** is the only constructor of a branded type
  `CanonicalTarget = { logical, physical, unresolved }`. It walks the components in order:
  - `.` is skipped;
  - `..` moves to the parent of the *current physical* directory;
  - a name is joined and checked with `lstat`; a symlink is expanded with `readlink` and its components are pushed in
    front of the rest (budget: 16 links, as now);
  - a missing component lets the rest join lexically. A `..` after a missing component, or an exhausted link budget, sets
    `unresolved`, which gives G8.
- **`logical`** stays the lexical spelling. The reviewer asked to keep both, and classifying both catches aliases in
  either direction.
- **Rules match components, not substrings.** In `qa/src/path-rules.ts`, `hasRun(path, ['backend','data'])` is a
  case-insensitive, contiguous component match anywhere in the path. This keeps the protection for the family checkout
  outside this worktree, and `backend/database.ts` no longer matches. `isEnvFile` uses the same component split.
- **One matcher for all three callers.** These use `path-rules.ts`:
  - the tool guard: `classifyFile` accepts only `CanonicalTarget`;
  - the staged guard (`pathFinding`): git paths are already normalized and relative to the repo;
  - Bash path tokens in `commands.ts`.

  The heredoc text check stays a text check.
- **Delivery** (`deliver.ts` `targetsOf`) keys briefs by `resolveTarget(...).physical`, so guard and delivery agree on
  the target.

### 2.4 Safety during the change

The hook fails closed, and a broken import locked the session out during T107. Every change is first tested by running
`qa/hooks/claude-pretool.sh` against a temporary copy with sample payloads (allow, G1, G7, G8). The edit is applied to
the live file only after that. `guard.ts` is gate-protected (S4/G2), so **the parent commits it** with
`QA_APPROVED_GATE_CHANGE=1`.

### 2.5 Test plan

1. Red tests on a temporary-directory fixture:
   - `link/../x` with `link → backend/data/sub` gives G1 (fails on `cdea422`);
   - `backend/database.ts` is allowed (fails on `cdea422`);
   - `Backend/Data/x` gives G1;
   - a link loop gives G8;
   - `missing/../backend/data/x` gives G8 or G1, never allow.
2. **Differential oracle.** For every *existing* target in a generated tree of up to 3 levels with links, check that
   `physical === realpathSync.native(target)`. The kernel is the independent oracle. For non-existent leaves, compare with
   `realpath` of the deepest existing ancestor plus the rest.
3. One table of positive and negative cases, shared by the tool guard and the staged guard, so they cannot drift apart.
4. Run `npm run mutate` on `paths.ts`, `path-rules.ts` and `guard.ts`.

### 2.6 Acceptance (binary)

- **P2a:** Yes if every differential case agrees with `realpathSync.native`.
- **P2b:** Yes if `link/../x` into `backend/data` is denied and `backend/database.ts` is allowed by both the tool guard and
  the staged guard.
- **P2c:** Yes if no code outside `paths.ts` constructs a `CanonicalTarget`. The brand makes this a type error, and a
  type-level test proves it.

---

## 3. Delivery acknowledgement (M3)

### 3.1 Problem and evidence

`contextOutcome` (`qa/src/context/deliver.ts:33`) claims the record (`O_CREAT|O_EXCL`) and only then renders the brief that
becomes the deny reason. An injected failure on the third resolver call returned a warning, with the record already
present. The retry returned `{}`: the brief was never delivered, and it never will be. A crash after `openSync` leaves an
empty file, and `hasRecord` accepts any regular file.

### 3.2 Root cause

A single file means both *someone is delivering* and *it was delivered*. The record is written before the only step that
can fail.

### 3.3 Design: an explicit acknowledgement state machine

```
absent ──claim (O_EXCL, "pending <pid> <ts>")──▶ pending ──stdout written──▶ delivered ("delivered <digest>", tmp + rename)
   ▲                                               │
   └──────── stale (older than 30 s) or unreadable ◀┘
```

1. **Render once.** Render every brief that is due, and use that render for both the validation and the `reason`. A
   resolver failure happens before any claim, so it leaves no record.
2. **Claim `pending`** with `O_EXCL`.
3. **Emit**: write the deny JSON to stdout synchronously.
4. **Mark `delivered`**: write a temp file, then `rename` it over the record (atomic), with the brief digest.

`recordState(key)` returns `delivered` only when the content parses and the digest matches. Empty, garbled or stale
`pending` records count as `absent`. A fresh `pending` record from another process is allowed, with a note on stderr.
That parallel-write race already exists and stays documented.

**Acknowledgement boundary.** Delivery counts at "the hook wrote the deny JSON to its stdout". The hook cannot observe
whether the model read the reason, and the note says so in `docs/qa/trust-loop.md`. The guarantee changes from
*at-most-once* (lost briefs possible) to **at-least-once**, where a duplicate brief is possible after a crash. A duplicate
costs one extra deny, while a lost brief defeats the feature.

### 3.4 Test plan

1. Red test: with a resolver failure injected at each call index, the next invocation delivers the brief. This fails on
   `cdea422`.
2. Red test: an empty record file is not treated as delivered.
3. **Crash-point model.** Kill (simulated by throwing) at each step: 1, 2, 3, 4. For each crash point, the next
   invocation must deliver *or* the brief must already be marked `delivered` after a successful emit. No crash point may
   end in "record says delivered, stdout never written".
4. The existing exclusivity test (two claimants, one winner) stays.

### 3.5 Acceptance (binary)

- **P3a:** Yes if, for every crash point, a brief that was never emitted is emitted on the next write attempt.
- **P3b:** Yes if a `delivered` record exists only after its stdout write returned.

---

## 4. Figure flag inertness (M4, M6, M10, M11)

### 4.1 Problem and evidence

With `FIGURES_ENABLED` off:

- **M4.** `listAttempts` (`backend/src/memory/attempts.ts:48`) always joins `attempt_figures` and
  `attempt_figure_sources`. `sameItem` (`shared/src/question.ts:41`), `summary.ts:23`, `memory/reading.ts:74` and the SQL
  `SAME_ITEM` in `figures/revoke.ts:9` then use the figure identity. Identical homework attempts collapsed to one row
  without metadata, but stayed two rows once a figure row existed.
- **M6.** `publicLesson` (`brain/reading.ts`) spreads every lesson field, so `readingFor` serializes `lesson.source` to the
  voice model.
- **M10.** The `followup` and `review` route schemas (`routes/reading.ts:16–22,45,57`) always validate `figure`.
  `figure:null` returns 400 where main returned 404.
- **M11.** `web/src/figure/enabled.ts` caches the first successful settings response for the life of the module.
  `ToolPanels.tsx:22` makes a finished grade wait on that settings request.

### 4.2 Root cause

The flag is checked at about 20 call sites (`figuresOf(deps)`, `flag && …`, `if (!figures)`). Every site that does not
check it falls through to the "on" behavior. Off is a *missing check*, not a *chosen implementation*.

### 4.3 Design: a null-object feature chosen once

- **`FigureFeature`** (`backend/src/figures/feature.ts`) is built once in `server.ts` from `config.figuresEnabled`:
  `ON` or `OFF`. It owns every figure-dependent choice:

  | Member | `OFF` | `ON` |
  | --- | --- | --- |
  | `attemptQuery` | main's SQL without figure joins | today's SQL |
  | `sameItemSql` | text-only masking (main's) | today's `SAME_ITEM` |
  | `schemas.followup` / `schemas.review` | main's original schemas, unknown keys stripped | figure-aware |
  | `record*`, `sweep`, routes | no-ops / unregistered | today's |

- **The loader needs the feature.** `listAttempts(db, feature, …)` has no default. All six callers must pass the feature
  that `server.ts` chose, so a call site that forgets it fails the typecheck. The `OFF` loader never sets
  `Attempt.figure`, so `sameItem` sees no figure on either side.
- **Typed voice payload (M6).** `PublicLesson` is an explicit field pick (`id`, `title`, `questions[{ n, text, options,
  … }]`), with no spread. This holds whatever the flag, because `source` is internal either way.
- **Web (M11).**
  - Delete the module cache.
  - `/api/grade` and the reading responses already know the flag, so they return `features: { figures }`.
    `ToolPanels` reads it from the grade response it already awaits, which removes the extra wait.
  - `useFiguresEnabled` reads it from each settings response when the page mounts. A backend restart into off is then
    seen on the next response, with no reload.

### 4.4 Test plan

1. **Flag-off parity suite.** This is the single oracle for M4 and M10. Build two databases from the same event script:
   - **A**, recorded with the flag on, so figure tables are populated;
   - **B**, recorded with the flag off.

   Restart both with the flag off. Summary, history, 错题本 rows, review refresh, deletion masking and every reading-route
   response, including `figure:null` inputs, must be **identical** apart from ids and timestamps. The script includes an
   on → off restart.
2. A red test for M6: put a sentinel in `source` and in an unknown nested key, and assert that neither appears in the
   `readingFor` string.
3. A red test for M11: settings change from on to off, and two loads return `true, false`. A stalled settings request
   does not delay a delivered grade.
4. A red test for M10: an expired id with `figure:null` returns 404, as on main.

### 4.5 Acceptance (binary)

- **P4a:** Yes if the parity suite finds no differences across restart and on → off.
- **P4b:** Yes if no lesson field outside `PublicLesson` reaches the voice payload.
- **P4c:** Yes if the web shows the flag from the latest response and grade delivery never awaits settings.
- **P4d:** Yes if `listAttempts` without a feature argument fails the typecheck.

---

## 5. Listen gate ordering (M5)

### 5.1 Problem and evidence

In one React commit, effects run in declaration order: A `set(settled)` (`listen-gate.ts:34`), then C `cancel()` and
D `drop()` (`useGateInvalidation`, line 47). Suppose a held start, a slot settling and a child-turn change all land in one
commit. The start is then released *before* the invalidation, and listening starts once. `afterQuestion` checks the
question, auto and idle, but not the child turn.

### 5.2 Root cause

The gate takes its state from two hooks in two places (`useReadState` and `useReadVoice`), and only effect order decides
which runs first.

### 5.3 Design

- **A pure step function.** `gateStep(prev: GateInput, next: GateInput): GateEvent[]`. `GateInput` is
  `{ settled, auto, lesson, said, question, phase }`. It always lists events in this order:
  1. `cancel`, if `auto`, `lesson` or `said` changed;
  2. `drop`, if `question` or `phase` changed;
  3. `release`, if `settled` became true.
- **One effect.** `useListenGate(input)` is called once in `ReadAlong`, after both hooks. It keeps `prev` in a ref and
  applies `gateStep` in that single effect, which replaces effects A, C and D. The unmount cancel (effect B) stays.
- **The generation travels with the held start.** `hold(fn)` records the generation at the moment it was held, and
  `release` runs `fn` only if the generation is unchanged. This is checked inside the gate, not only in `afterQuestion`.

### 5.4 Test plan

1. A table test of `gateStep` over every pair of `GateInput` values that differ in any subset of fields (2⁶ change masks):
   invalidations always come before release.
2. A red hook test (`renderHook`): settlement and a child-turn change in *one* rerender give zero starts. This fails on
   `cdea422`.
3. Journey J11 stays green. The mic audit (`qa/e2e/mic-audit.ts`) shows no extra playback overlap.

### 5.5 Acceptance (binary)

- **P5a:** Yes if a simultaneous settle and invalidation in one commit never starts listening.
- **P5b:** Yes if `useListenGate` is the only place that calls the gate's `set`, `cancel` or `drop`, apart from unmount
  and the explicit `stopChatBeforeRead`.

---

## 6. QA tooling trust (M7, M8, M9)

### 6.1 Problem and evidence

- **M7.** Base blobs travel as `@base/<path>` entries in the same `SourceFile[]` as candidate files (`repo-files.ts:12`,
  `checks/run.ts:21`). A candidate file named `@base/web/x.ts` was accepted as a trusted base. Also, `qa-allow(C10)` on
  line 1 of `qa/code-limits.txt` suppressed the provenance error.
- **M8.** `visitFn` visits only `fn.body` (`limits-measure.ts:89,92`). Functions in parameter defaults are never measured,
  and neither is a function that is the expression body of an arrow. A 53-line `describe` callback is exempt by design.
- **M9.** `executedSteps` (`journey-steps.ts`) credits every call that appears anywhere in a test body. That includes dead
  callbacks and `if (false)` branches, and it misses `const run = f; run()`.
- **M13 (new, P1).** On main `cdea422`, `npm run verify:checks` gives **27 C10 errors**, all from
  `provenanceFindings` (`limits-provenance.ts:22`). The code is identical to `e48dba4`, where verify passed. Only
  docs and tasks changed. The base for provenance is the merge-base with `origin/main`. On the PR, that base was the
  pre-T107 main. After the merge, it is main itself. Two kinds of baseline entry are now errors:
  - Loose entries are now errors. `brain/reading.ts` is baselined at 226, and the base measures 224.
  - Stale entries are now errors. For example, `persistObservation` is no longer a violation.

  On the PR, these were only notes saying "lower it" or "remove it". So every merge that leaves the baseline loose
  turns main red, and every branch cut from main inherits the failure.

### 6.2 Root cause

- **M7.** Trusted and untrusted inputs share one channel and one suppression path.
- **M8.** The traversal lists the places to visit instead of visiting every child.
- **M9.** Static analysis is being used as proof of *execution*, which it cannot give.
- **M13.** Provenance rejects a baseline *file* instead of limiting the *allowance*. "Looser than the base" and
  "launders a new violation" become the same error, even though the first one grants nothing.

### 6.3 Design

- **M7: a separate trusted channel.**
  - `runChecks(checks, files, base: BaseSnapshot)`, with `BaseSnapshot = { rev, files: ReadonlyMap<string,string> }`,
    read only by `readBaseFiles`.
  - A candidate path beginning with `@base/` is a finding.
  - `Finding` gains `integrity: true`. Provenance and baseline findings carry it, and `isAllowed` never suppresses them.
- **M13: the allowance is the minimum, and a loose entry is a note.**
  - The effective allowance for a key is `min(baseline, base measure)`. If the base has no measure for that key, the
    entry grants nothing and the normal hard limit applies.
  - C10 reports a violation when the current measure exceeds the allowance. The violation is on the source file and
    line, the same as any other violation.
  - Loose and stale entries become notes ("lower it" or "remove it"), whatever the base is.
  - Nothing can be laundered, because a raised or invented entry never raises the allowance above the base. The
    provenance error and its suppression path (M7) disappear.
  - **No baseline edit is needed (parent decision, 22 December 2026).** The `min` rule alone turns main green, because
    every current error is a loose or stale entry. The file never needs editing just because a branch merged.
    Tightening stays optional housekeeping, prompted by notes.
- **M8: a generic visit.**
  - `visitFn` visits `params` and then `body`, using the same `visit` dispatch. An arrow's expression body is visited as
    a node, not only through its children.
  - Container rule (parent decision, Q4): a `describe` or `suite` callback is measured on its **own lines**, its span minus
    the nested `it`/`test` callbacks. More than 20 own lines is a violation.
- **M9: runtime proof, static declaration.**
  - `executedSteps` is renamed `declaredSteps`. It feeds the feature map as a *declaration*. Simple `const` aliases are
    resolved, and that is all.
  - **Proof:** a new verify sub-step, after e2e, reads `qa/runs/<run>/e2e/e2e.json`. For each journey case it compares the
    step attachments (`/^\d+ /`, written by `steps.ts:8`) with the declared labels.
    - A declared label that is never attached fails.
    - An attached label that is not declared fails.
  - Dead code and missed aliases both fail this way, so the static analysis no longer has to be precise.

### 6.4 Test plan

1. Red tests, one for each M7–M9 probe in the review:
   - a reserved base path;
   - `qa-allow` on provenance;
   - a parameter-default arrow;
   - an arrow returning an arrow;
   - a 53-line `describe` with short `it`s (own lines);
   - a dead callback, `if (false)` and an alias.
   - M13: with base equal to the candidate, a loose entry gives a note, not an error. A raised entry still cannot
     license growth past the base. An invented entry for a new violation still fails at the source line.
2. Reconciliation runs on the last green run (`20261222-030100-e48dba4`). It must pass, apart from any real gaps it finds.
   Those are fixed or listed.
3. Run `npm run mutate` on `limits-measure.ts`, `limits-provenance.ts` and the reconciler. The checks are gate files, so
   **the parent commits them** (S4).

### 6.5 Acceptance (binary)

- **P6a:** Yes if no candidate file can supply or impersonate base content, and no inline marker suppresses an integrity
  finding.
- **P6b:** Yes if every function node, including those in parameters and expression bodies, is measured or matched by an
  explicit, tested exemption rule.
- **P6d:** Yes if `npm run verify:checks` passes on a merge commit whose candidate passed on its branch, with no
  baseline edits.
- **P6c:** Yes if `npm run verify` fails when a declared journey step is not attached at runtime, or when a runtime step
  is not declared.

---

## 7. Recommended implementation order

The clusters touch separate files, apart from the noted overlap, so they run as two parallel waves. Each slice goes red →
green. Run `npm run check:fast` and the offline checks per slice, and one full `npm run verify` per wave, not per slice.

| Wave | Slices (parallel) | Why this order |
| --- | --- | --- |
| 0 | **M13**: the `min` rule with its red test. No baseline edit | Main is red. Every later slice needs `verify:checks` green |
| A | **1** manual review · **5** listen gate · **4** flag inertness | Family-visible first. They are independent (backend memory / web reading / figure feature). 4 is the largest, so it starts first |
| B | **2** guard paths → **3** delivery · **6** QA tooling | Agent-facing. 3 waits for 2, because both touch `hooks/pretool.ts` and delivery reuses `resolveTarget`. 2 and 6 need parent commits (S4), so they are batched for one approval |
| C | Full verify, `verify:done`, then Codex round 4 on the whole diff | One independent review covering all clusters |

Each fix adds a ledger row (R212 onward) with the red test as its enforcer. This plan does **not** include T108 (figure
design) or the guards plan's Order 1. Order 1's code guards come after wave B, because they build on `path-rules.ts`.

## 8. Boundaries

No live spend, new dependencies, edits to locked eval gold or baselines, deployment or family-server restarts. No
retroactive change to family records beyond the derived backfill in Q1, if the parent approves it. The figure flag stays
off by default.

## 9. Open questions for the parent

| # | Question | Recommendation |
| --- | --- | --- |
| Q1 | Should migration 13 mark existing `err='review'` rows as manual (`INSERT OR IGNORE INTO attempt_reviews SELECT id, ts FROM attempts WHERE err='review'`)? It is derived and idempotent, and it adds no new facts. | **Yes.** Without it, old reviews lose precedence on their next wrong answer |
| Q2 | When you edit a row's 错误类型 in the editor to something other than `review`, should that clear the manual flag? | **Yes, clear it.** Your edit wins, and no new UI is needed |
| Q3 | Is at-least-once brief delivery acceptable (a duplicate deny is possible after a crash, but a brief is never lost)? | **Yes** |
| Q4 | Should `describe` callbacks be measured on own lines (span minus nested tests, ≤ 20), or held to the full 20-line limit? | **Own lines.** Full enforcement would split most spec files for no reader benefit |
| Q5 | Should the task ID stay T107, closing CTX2, A2, B2 and FLAG, with a new `TOOLS:unit` criterion for cluster 6? Or open a new task? | **Keep T107** and add `TOOLS:unit`, so the evidence chain stays in one place. You commit the `acceptance.yaml` edit (S4) |
| Q6 | Should M4 (latent until the flag was once on) be in wave A, or wait for T108? | **Wave A.** FLAG cannot be MET without it, and the parity suite also protects T108 |
| Q7 | M13: must `qa/code-limits.txt` be edited after every merge? | **No (decided).** The `min` rule makes loose or stale entries notes, so no baseline edit is needed now or after future merges |
