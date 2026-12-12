# T57 dogfood review: triage of every finding

Six reviews of `origin/main..6ddd45f`, in three parts, because a 1.08 MB prompt is over Codex's 1,048,576-character
limit and too large for one fresh context. The parts are P1–P2 (origin/main..a589852), P3 (a589852..ae3e3ef) and
P4 (ae3e3ef..6ddd45f). Reviews: `qa/reviews/T57-{claude,codex}-{p1p2,p3,p4}.md`. Ids: C = fresh-context Claude,
X = Codex, then part and number (C12-4 = Claude P1–P2 #4).

Each numbered finding has a disposition below. The parent chose the follow-ups on 2026-12-12.
The original reports retain the reviewers’ severities. The groups below use the triage priority.
X3-2 was a P0 in the review and is fixed in 09d3118.

## P0

| Id | Finding | Status |
|---|---|---|
| X12-2 | pre-commit read git's quoted names: a photo named `练习.jpg` passed S1 | fixed 11481dc (real hook in a throwaway repo) |
| X12-1, C12-4 | `QA_REUSE=1` journeys accept any healthy server (could drive her app) | fixed 837ef38 (globalSetup: seeded child, never :8787) |
| X3-1 | J8/J10 cleanup deletes every Lab fixture, even one it did not make | fixed 34783fe (only its own; and 837ef38 means only the seeded server) |
| X4-1 | review screen and pre-commit miss `Authorization: Bearer <opaque key>` | fixed f72c1c3 |
| X4-2 | a data-URL photo split over concatenated lines passes the image screen | fixed f72c1c3 (a cut or line-ending prefix is refused, in both screens) |

## P1

| Id | Finding | Status |
|---|---|---|
| C4-1 | R37 follow-up: `--output="<data>"` and `>\| "<data>"` are still blanked | fixed 5afdd42 (also `&>`, which was missed even unquoted) |
| C3-1, X3-4 | silent-wrong-mark gate passes a run that measured no marks | fixed 46d14bc (fails when the gate is set, warns when not) |
| C12-3, X12-6 | merge:safe merges a PR that names no task | fixed fa17359 for missing task IDs. Follow-up M covers empty CI results. |
| C12-2, X12-7 | HARNESS omits `qa/e2e/`, `qa/fixtures/replies/`, the features README (QD14 says harness) | rejected: already fixed after the reviewed range (T48b / QD14 added them; `qa/src/evidence.ts` HARNESS) |
| X12-5 | merge:safe `--dryrun` typo does a real merge | fixed fa17359 (unknown flag: exit 2) |
| C12-5, X12-9, X3-16 | C6 misses double quotes, nested generics, multi-line route declarations | fixed a290bcf (quotes were already read; generics and multi-line now) |
| X12-10 | C7 ignores `.spec.ts` (a skipped journey) | rejected: already fixed after the reviewed range (`focus.ts` reads `.spec.ts`) |
| X12-11 | C5 accepts an enforcer named only in a comment | fixed a290bcf (comments are stripped first; an `it.each` case row still counts) |
| X12-8 | log freshness skips QD13 unnamed follow-ups | rejected: already fixed after the reviewed range (a5cea73, T48b; test "P2 review #7") |
| X12-3 | an api log proves an AC even when its command failed | follow-up L. The dry run on merged PR #2 must exit 1, so the expected exit needs to be explicit. |
| C12-1, X12-4, X3-6, C3-2 | ui/eval evidence judged by existence (not freshness, not PASS) | UI already fixed by T48b and 46d14bc. The exact journey step must pass in the verified revision. Eval result validation is follow-up E. |
| X12-12 | J2 corrects a real wrong answer, not a misread (fixture reads what it shows) | fixed 2154b21. Sheet 6 has 13 in item 2 and a genuine mistake in item 3. |
| X12-13 | J3 counts PDF pages but not A4 size or which content is on which page | fixed 2154b21. J3 checks both page sizes and extracts the six questions and six answers from the PDF. |
| X12-14 | prove.sh cleanup can stop another run's server | fixed 08fa9a6. Acquire ownership before installing cleanup and verify the launch token before signaling. |
| X12-15 | sign-off dates are not validated; a wrong-kind ref shows as signed | fixed 46d14bc |
| X3-2 | eval budget checked between jobs; a retry can spend past it | fixed 09d3118. Check recorded spend before each grading, practice and explanation request, including retries. A request in flight can still cross the cap. |
| X3-3 | compareRun ignores case and repeat coverage | fixed 46d14bc (calls and blanks per repeat must match; an empty run fails) |
| X3-5, C3-6 | `--add-marks` checks aggregates, not per-item readings | fixed 46d14bc (`--live <eval.json>`: call by call; all files or none) |
| X3-7, C3-5 | Lab table puts scores on rows by each column's own numbering/order | fixed 46b54f7 and e6bd33d. Shared rows use the reading index from scoring. J10 reverses the model order of steps and checks cell and header positions. |
| X3-8 | items fallback with any named step drops repeated unnamed items | fixed 3b46f54. Number fallback includes the occurrence within a part. |
| X3-9 | practice check can compute a different exercise than shown | fixed ae9b78d for explicit equations and ○ comparisons in either language. Semantic word problems still need rubric review. |
| X3-10, C3-3 | hint guard: ● runs in the hint, the opposite sign, Chinese numerals, answer = operand | fixed ae9b78d and 77c32af. Retain questions about pairing and the size of a share. |
| X3-11 | make-ten passes on naming 凑十 alone | fixed 09d3118. The explanation needs a step using ten. |
| X3-12 | judge replay joins by item id only | fixed 09d3118. Match the exact input and flag historical prompts. Eight changed rubric prompts make the replay report-only. |
| X3-13 | pre-commit runs the working-tree generator, not the staged one | fixed 08fa9a6. The hook runs generator bytes from the index in a scratch directory. |
| X3-14 | eval run directory race | fixed 09d3118. Exclusive directory creation handles four concurrent writers. |
| X3-15 | truth validator skips the check on a blank item | fixed 09d3118. Blank arithmetic and comparison items need a computable check. |
| X4-3 | review CLI trusts a manifest added in the same range (R28) | rejected for the local-only CLI. The commit hook regenerates from the index (08fa9a6). Before external reviews resume, recheck provenance independently for ranges that bypassed the hook. |
| X4-4 | a copied captured log is sent | fixed 9272fce. Withhold matching blobs. |
| X4-5 | `--prompt-only` can exit before stdout drains | fixed 9272fce. Wait for stdout to drain. |
| X4-6 | acceptKinds drops a wrapped Accept line | fixed 46d14bc |
| X4-7 | selftest reads seeds from the working tree, labels the run HEAD | fixed 7751030. Read committed patches. |
| X4-8 | a seed's expected text may match a finding HEAD already has | fixed 7751030. Require a passing clean report at the same revision. |
| X4-9 | C4's old `element={…}` branch flags `views.Render()` | fixed a290bcf (the branch is gone; the T56b pattern covers it) |

## P2

| Id | Finding | Status |
|---|---|---|
| C12-6 | `/api/speak` 500 is invisible to the journeys | fixed 2154b21 and 2d02079. Record API 4xx/5xx responses and require J1 and J6 to receive successful nonempty audio. |
| C12-7 | J2 "old explanation dropped" is vacuous (sheet is 5/5) | fixed 2154b21. Play the explanation for 9 + 4 and exclude the old 7 + 6 text. |
| C12-8 | J1 never asserts nothing is marked before she confirms | fixed 2154b21. Only numbers appear before confirmation and no attempts have been submitted. |
| C12-9 | S1 trusts a staged MANIFEST | rejected: QD16 regenerates every listed file at the commit door |
| C12-10 | no-tsx hook branch lets `npm install && …` through | fixed 08fa9a6. Only exact npm install and npm ci Bash commands can recover. |
| C12-11 | an ALLOW_SPEND inherited from the shell is not asked about | follow-up S. Inherited permission remains a separate spend-policy decision. |
| C12-12 | testConfig's scratch assert cannot fail | fixed 33edb1a and 57fe8ee. Check the scratch root against the live directory before creating it. |
| C12-13 | features README counted as "not behaviour" | fixed fa17359 |
| C3-4 | a right ○ read as "" is not counted as a wrong mark | follow-up B. The app shows a grey ○ and saves a mistake. Keep the existing red ✗ metric. |
| C3-7 | `T60:` / `T52/T52b` name no task | fixed fa17359 |
| C3-8 | journey step matched by substring | fixed 46d14bc |
| C3-9 | T47 AC4 text outdated | fixed 33edb1a. AC4 describes the four saved attempts. |
| C3-10 | `qa/evals/` truth is not harness | follow-up H. Existing protection for gates and baselines remains. |
| C4-2, C4-3 | C4: `PAGES[path]!()` missed; `Symbol()`, `Date()`, `Error()` flagged | fixed a290bcf and b72c2ab. Include Pages.Check() and (PAGES[path])() while allowing ordinary methods and globals. |
| C4-4 | BARE_KEY flags identifiers with digits (it blocked committing the P4 review itself) | fixed 521d635 (constants and `;`-ended identifiers are names; `ghp_…` still refused) |
| C4-5 | T55's open proposal line sits under T55b | fixed 33edb1a. |
| C4-6 | HANDOFF stale | fixed in the T57 handoff and task list. |
| C4-7 | Codex's read-only sandbox can read the disk | fixed a2724a7. The parent suspended external reviews pending stronger isolation. Only local prompt preparation remains available from the CLI. |
| C4 (tests) | steps test does not pin mutate before build | fixed 7751030. Pin the entire step order. |
| C4 (question) | `ls <data> \| source /dev/stdin` | fixed 5afdd42 |
| C4 (question) | selftest env could carry TUTOR_DATA_DIR | fixed 7751030. Strip TUTOR_DATA_DIR from the seeded process. |

## Follow-ups reserved for separate review

The parent left these changes out of T57 on 2026-12-12. No thresholds, baselines or permission rules changed for these decisions.

| Ref | Separate decision | Acceptance example |
|---|---|---|
| L | Declare the expected exit for each captured command | An unexpected exit 1 fails. The T42c refusal on merged PR #2 explicitly expects 1. |
| E | Validate the eval suite and expected result | Reject metadata-only JSON and a failing compare cited as a pass. Preserve negative regression tests. |
| H | Treat eval truth, generators and labels as harness changes | A label-only change requires parent review and prevents an automatic merge. |
| S | Block inherited spend permission | Inherited ALLOW_SPEND alone cannot start a billable job. |
| M | Require successful CI before automatic merge | Empty or entirely skipped checks cannot authorize a merge. |
| B | Count correct answers read as blank separately | Report a missed ○ as a missed blank while the red ✗ count stays unchanged. |
