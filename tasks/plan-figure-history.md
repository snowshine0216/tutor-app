# T108 Original figure in 学习情况 (figure history): plan stub

Status: **paused behind `FIGURES_ENABLED` (default off).** Split out of T107 after Codex round 2, chosen by the parent on
2026-12-22. This is a stub: the first piece of work is a design spec (`docs/SPEC-figure-history.md`), written before any
implementation resumes. Task list: [todo-figure-history.md](todo-figure-history.md). Criteria: `tasks/acceptance.yaml` T108
(C1, C2, C3, H1; the spec may still revise them).

## Goal

Keep the original printed diagram of a visual question (solids to count, a clock, a pictured choice) next to the child's
answer in 学习情况, so a parent reviewing a mistake can see what the question looked like. Concretely, "fix C" of the
verification pilot:

- **extract**: the existing photo call proposes figure regions (`figure`: `text-only`, `diagram` with normalized regions, or
  `uncertain`); invalid regions degrade to `uncertain`, never a guessed crop.
- **stage and bind**: the page crops the exact uploaded pixels, stages the crop under a server-issued ref, and the attempt
  save binds it; a known visual question without a crop is saved `missing`.
- **persist and display**: 答题记录 shows the row's own figure (thumbnail, accessible zoom, retention note), says 配图缺失 with a
  manual 补充配图 when there is none, and deleting the row revokes the crop.
- **identity**: two questions with the same stem but different figures stay two history rows; a figure belongs to its own
  source photo, occurrence and hash.

## What exists behind the flag

Everything below is in the T107 branch (`feat/t106-verification-pilot`), runs only with `FIGURES_ENABLED=1` and is inert
otherwise (tests in `backend/src/figures/flag-off.test.ts`, `web/src/figure/flag-off.test.tsx`, journey `J1 figures-off`).

- **Commits** (oldest first): `ccd5e8c`, `a44ccb2` (persistence, routes, voice privacy), `73a9293` (contract and parser),
  `d046b94`, `f4fe768` (web crop, binding, staging), `651c021`, `3c67bde`, `4b7f574` (display), `0140c39` (J14 figure-history),
  `17084b7`, `b1835f0` (source identity), `5f4d69c`, `9f1b89c` (occurrence ids, pending crops), `da1b969` (image validation),
  `b48e9a0` (revocation), `ba0d2b0` (cleanup), `5632521` (integrity), then the T107 split commit that adds the flag.
- **Backend**: `backend/src/figures/` (`store`, `bind`, `occurrences`, `pending`, `revoke`, `integrity`, `sweep`, `expiry`,
  `image`, `jpeg`, `png`, `image-size`), `backend/src/routes/figures.ts`, figure parts of `routes/memory.ts`,
  `routes/reading.ts`, `routes/voice.ts`, `routes/attempt-management.ts`, `memory/{attempts,history,question,reading}.ts`,
  `brain/{parse,prompts,reading-prompt,reading}.ts`, `voice/tools/sheet.ts`.
- **Shared**: `shared/src/figure.ts`, occurrence and visual helpers in `shared/src/problems.ts`, `figure`/`occ` on `GradedItem`
  and `LessonQuestion`.
- **Web**: `web/src/figure/` (`binding`, `crop`, `stage`, `useFigures`, `FigureCard`, `notice`, `enabled`),
  `web/src/check/ConfirmPanel.tsx`, `web/src/dashboard/{FigureCell,figure-cell,History}`, `web/src/reading/listen-gate.ts`,
  `web/src/photo.ts`.
- **Database migrations 9 to 12** (`figures`, `attempt_figures`, `attempt_figure_sources`, `figure_occurrences`,
  `figure_occurrence_meta`, `figure_pending`). They are additive `CREATE TABLE/INDEX IF NOT EXISTS` and **stay**: removing them
  would be riskier than leaving empty tables. They will be created on the family database when T107 deploys; with the flag off
  nothing writes to them. Any T108 schema change is a new migration (13 or later), never an edit of 9 to 12.
- **Evidence**: figure unit, model and fuzz tests (flag on), J14 `figure-history` and J11 `figure-race` (private server with the
  flag on), the scripted figure groups in `npm run eval -- reading --mode scripted` (flag on in the job).

## Why it is paused

Codex review round 1 (17 findings) and round 2 (re-check plus N1 to N17) kept finding identity and data-safety defects in this
one feature: each fix moved the problem (occurrence ids fixed #3 but exposed N2; staging gates fixed #7 but exposed N3 and N5;
validation fixed #9 but N7 remains). The pattern says the model is wrong, not the details: recognition generations, photo
identity and occurrence ids are mutable and shared where they must be immutable and carried end to end. The parent chose to
stop patching, ship T107 with 0a, 0b, A and B, keep the feature inert, and write a design spec first.

## Open figure findings

Review files (outside the repo, so the essentials are copied here): `~/Work/agent/t106-gate/T107-codex-review.md` (round 1,
#1 to #17) and `~/Work/agent/t106-gate/T107-codex-review-r2.md` (round 2: round-1 status table, N1 to N17).
Candidate reviewed in round 2: `329dce6`. Severity P1 unless noted. Each scenario below is a red test for the spec.

### Round 1, partially fixed

| id | Summary | Failure scenario that still matters |
|---|---|---|
| #3 | Printed number and part are not occurrence identifiers. | Two sections both print question 1 (one diagram, one uncertain): they collapse into one slot, and the save order decides who gets the crop. Fixed for stamping, broken again by N2 (filtering). |
| #6 | An attempt is validated against caller-supplied coordinates only. | Question 2's text with question 1's ref and `occ` passed every check. Text checks were added; N3 and N4 show they are not an identity. |
| #7 | Saves race staging; deferred starts; stale crops. | The mic starts while the crop uploads, or an answer saves `missing` / picks an older crop. Gate and pending link exist; N3 (generations) and N5 (stale deferred start) remain. |
| #8 | Revocation assumes one figure id. | Same sheet checked twice (refs F1, F2, same pixels): deleting the visible attempt must revoke the earlier URL too. Fixed for identical copies; N6 (a missing latest attempt) remains. |
| #9 | Image validation accepts undecodable content. | A header-only PNG or a 50,000-byte-fill JPEG passed. Rejected now; N7 shows invalid raster/scan data still passes. |
| #12 | Expired and replaced files linger. | An abandoned upload is never cleaned if nothing else stages. Sweep added; N9 shows a failed delete loses the retry record. |
| #13 | A missing or altered file is advertised as available. | File removed, DB link kept: history says `available:true`, the image 404s. Handled by marking broken on read; N10 and N11 show that read is destructive and browser failures are stuck. |

### Round 2, new

| id | Summary | Failure scenario |
|---|---|---|
| N2 | Post-filter grouping ignores stamped occurrence ids (`shared/src/problems.ts`). | Two question-1 groups, each 算式 and 答, ids `[0,0,2,2]`; filtering out the two middle help rows yields one attempt combining the first 算式 and the second 答, bound to occurrence 0. |
| N3 | Recognition generations share mutable occurrence ids, refs and pending registrations. | Save question A pending at `W/0`, re-record the sheet with question B at `W/0`, reconcile B's crop: A gets B's crop; an old linked ref also resolves for B; the browser keeps same-scope slots across regrades. |
| N4 | The server lets the occurrence binding be omitted and trusts lossy text equality. | `resolveAll` returned `[undefined]` for a recorded visual question with no `figure`; recorded `a b` accepted `AB`; identical stems cannot tell substituted answers apart. |
| N6 | Deletion and history disagree about a missing figure's identity. | Earlier linked attempt and newer missing attempt share `W/0`; history shows only the newer; deleting it prunes nothing and the older crop stays `available:true`. |
| N7 | Validators still accept undecodable images; PNG chunk accumulation copies repeatedly. | A 16x16 JPEG with an empty SOS and one entropy byte, and a CRC-valid PNG whose raster has illegal filter byte 5, both returned `ok:true`. |
| N9 (P2) | Cleanup deletes its retry information before the file delete succeeds; some post-commit errors roll back invalidly. | `rmSync` fails in `purgeExpired`: first run throws, second finds zero rows, the file is never retried; a failure at `BEGIN IMMEDIATE` after staging writes the file outside the catch. |
| N10 | GET requests permanently unlink and delete family crops. | A temporary mount outage during history makes `existsSync` false: `markBroken` clears every link and deletes the figure row; a same-size hash mismatch on the image GET removes the file. |
| N11 (P2) | A browser-only image failure leaves the cell stuck. | A transient network error sets `failedUrl`; the refreshed row still says the same URL, with no occurrence data, so the cell shows missing forever with no retry or attach. |
| N17 | Refreshing a known visual question with no new crop destroys the earlier crop. | L1 saved a linked crop for source S occurrence 1; L2 recognises S and reviews with `{missing:true}`: the attempt becomes missing and the figure row is pruned. |

Not in scope for T108 (stay with T107): N1, N5 (A), N8, N12 (CTX2), N13, N14, N15, N16 (QA harness).

## Design questions the spec must settle first

1. **Recognition generation versus durable photo identity.** Introduce an immutable recognition generation id issued by the
   server per read/grade, carried through staging, save, reconciliation and the browser slots; keep the photo hash as the
   separate, durable identity used for history merging. State what a re-recognition of the same photo does to open
   confirmations, pending registrations and older refs (N3, #7).
2. **Occurrence id carried end to end.** The occurrence id is issued once, stamped on items, required on every attempt of a
   recorded worksheet (omission rejected, not defaulted), and used for grouping at every stage including filtering (N2, N4,
   #3, #6). Define the legacy path for unstamped inputs explicitly and keep it separate.
3. **Non-destructive GET with an explicit repair path.** Reads never unlink, delete or rewrite; an unusable file reports
   `unavailable` with recoverable occurrence metadata and keeps its bytes and hash; quarantine and removal happen only through
   an explicit repair, replace or delete operation (N10, N11, #13).
4. **Refresh preserves verified crops.** A refresh that supplies only `missing` or `pending` never replaces a verified crop;
   a verified new crop replaces it, or an explicit removal does (N17). Define the supersession relation once and use it for
   history, revocation and refresh (N6, #8).
5. **Full image decode validation without new dependencies.** Either validate actual bounded decoding or restrict accepted
   encodings to a fully validated subset (PNG filter bytes, JPEG scan data); linear chunk accumulation (N7, #9). No new
   dependency (a dependency needs the parent's approval).
6. **Cleanup retry records.** Persist pending file deletions or reconcile orphan files on every sweep; separate committed
   cleanup errors from rollback; cover a failed transaction acquisition (N9, #12).
7. **`n` column semantics.** Since migration 11 the `n` column of `figures` and `attempt_figures` holds the occurrence id
   while the printed number is display data in `figure_occurrences`. Decide whether to rename through a new migration, keep
   and document, or split into two columns, and how old (version 9) experimental rows are interpreted or backfilled
   (`occurrenceOfAttempt` currently reads their printed `n` as an occurrence id; recovery is unproven).

Also settle in the spec: what a family-visible failure says to the parent, the retention note, and how `FIGURES_ENABLED` is
turned on for the family (the parent's decision, with a backup of the database first).

## Resume conditions

1. Spec accepted by the parent (including the design questions above), registered as `docs/SPEC-figure-history.md`.
2. T108 criteria confirmed in `tasks/acceptance.yaml` and `qa/evidence/T108.yaml` created against the spec.
3. Red tests for every open finding above before any fix; flag-off tests keep passing throughout.
4. Independent review of the result before `FIGURES_ENABLED` is ever set outside tests.
