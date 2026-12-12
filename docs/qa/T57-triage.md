# T57 dogfood review: triage of every finding

Six reviews of `origin/main..HEAD`, in three parts, because a 1.08 MB prompt is over Codex's 1,048,576-character
limit and too large for one fresh context. The parts are P1–P2 (origin/main..a589852), P3 (a589852..ae3e3ef) and
P4 (ae3e3ef..HEAD). Reviews: `qa/reviews/T57-{claude,codex}-{p1p2,p3,p4}.md`. Ids: C = fresh-context Claude,
X = Codex, then part and number (C12-4 = Claude P1–P2 #4).

Status: **fixed** (commit), **fix** (to do, test-first), **parent** (a gate or policy decision), **rejected** (reason).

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
| C12-3, X12-6 | merge:safe merges a PR that names no task | fixed fa17359 (refused); empty PR checks: parent |
| C12-2, X12-7 | HARNESS omits `qa/e2e/`, `qa/fixtures/replies/`, the features README (QD14 says harness) | rejected: already fixed after the reviewed range (T48b / QD14 added them; `qa/src/evidence.ts` HARNESS) |
| X12-5 | merge:safe `--dryrun` typo does a real merge | fixed fa17359 (unknown flag: exit 2) |
| C12-5, X12-9, X3-16 | C6 misses double quotes, nested generics, multi-line route declarations | fixed a290bcf (quotes were already read; generics and multi-line now) |
| X12-10 | C7 ignores `.spec.ts` (a skipped journey) | rejected: already fixed after the reviewed range (`focus.ts` reads `.spec.ts`) |
| X12-11 | C5 accepts an enforcer named only in a comment | fixed a290bcf (comments are stripped first; an `it.each` case row still counts) |
| X12-8 | log freshness skips QD13 unnamed follow-ups | rejected: already fixed after the reviewed range (a5cea73, T48b; test "P2 review #7") |
| X12-3 | an api log proves an AC even when its command failed | parent (refusal logs exit 1 by design, T42c) |
| C12-1, X12-4, X3-6, C3-2 | ui/eval evidence judged by existence (not freshness, not PASS) | parent (gate tightening; re-opens T44–T47 ui refs) |
| X12-12 | J2 corrects a real wrong answer, not a misread (fixture reads what it shows) | fix |
| X12-13 | J3 counts PDF pages but not A4 size or which content is on which page | fix |
| X12-14 | prove.sh cleanup can stop another run's server | fix |
| X12-15 | sign-off dates are not validated; a wrong-kind ref shows as signed | fixed 46d14bc |
| X3-2 | eval budget checked between jobs; a retry can spend past it | fix |
| X3-3 | compareRun ignores case and repeat coverage | fixed 46d14bc (calls and blanks per repeat must match; an empty run fails) |
| X3-5, C3-6 | `--add-marks` checks aggregates, not per-item readings | fixed 46d14bc (`--live <eval.json>`: call by call; all files or none) |
| X3-7, C3-5 | Lab table puts scores on rows by each column's own numbering/order | fix (product) |
| X3-8 | items fallback with any named step drops repeated unnamed items | fix (product) |
| X3-9 | practice check can compute a different exercise than shown | fix (product) |
| X3-10, C3-3 | hint guard: ● runs in the hint, the opposite sign, Chinese numerals, answer = operand | fix (product, R30) |
| X3-11 | make-ten passes on naming 凑十 alone | fix |
| X3-12 | judge replay joins by item id only | fix |
| X3-13 | pre-commit runs the working-tree generator, not the staged one | fix |
| X3-14 | eval run directory race | fix |
| X3-15 | truth validator skips the check on a blank item | fix |
| X4-3 | review CLI trusts a manifest added in the same range (R28) | rejected: the commit door regenerates (QD16), so such a photo cannot land through the hook |
| X4-4 | a copied captured log is sent | fix (withhold any blob equal to a withheld one) |
| X4-5 | `--prompt-only` can exit before stdout drains | fix |
| X4-6 | acceptKinds drops a wrapped Accept line | fixed 46d14bc |
| X4-7 | selftest reads seeds from the working tree, labels the run HEAD | fix (read seeds from HEAD) |
| X4-8 | a seed's expected text may match a finding HEAD already has | fix (HEAD's verify must pass first) |
| X4-9 | C4's old `element={…}` branch flags `views.Render()` | fixed a290bcf (the branch is gone; the T56b pattern covers it) |

## P2

| Id | Finding | Status |
|---|---|---|
| C12-6 | `/api/speak` 500 is invisible to the journeys | fix (record /api 4xx/5xx) |
| C12-7 | J2 "old explanation dropped" is vacuous (sheet is 5/5) | fix |
| C12-8 | J1 never asserts nothing is marked before she confirms | fix |
| C12-9 | S1 trusts a staged MANIFEST | rejected: QD16 regenerates every listed file at the commit door |
| C12-10 | no-tsx hook branch lets `npm install && …` through | fix |
| C12-11 | an ALLOW_SPEND inherited from the shell is not asked about | parent (hook could refuse when its own env has it) |
| C12-12 | testConfig's scratch assert cannot fail | check, likely rejected (the assert refuses any `backend/data` path) |
| C12-13 | features README counted as "not behaviour" | fixed fa17359 |
| C3-4 | a right ○ read as "" is not counted as a wrong mark | parent (depends on how she sees `blank`) |
| C3-7 | `T60:` / `T52/T52b` name no task | fixed fa17359 |
| C3-8 | journey step matched by substring | fixed 46d14bc |
| C3-9 | T47 AC4 text outdated | fix (docs) |
| C3-10 | `qa/evals/` truth is not harness | parent |
| C4-2, C4-3 | C4: `PAGES[path]!()` missed; `Symbol()`, `Date()`, `Error()` flagged | fixed a290bcf |
| C4-4 | BARE_KEY flags identifiers with digits (it blocked committing the P4 review itself) | fixed 521d635 (constants and `;`-ended identifiers are names; `ghp_…` still refused) |
| C4-5 | T55's open proposal line sits under T55b | fix (docs) |
| C4-6 | HANDOFF stale | fix |
| C4-7 | Codex's read-only sandbox can read the disk | parent (sign off on the risk, or a stricter sandbox) |
| C4 (tests) | steps test does not pin mutate before build | fix |
| C4 (question) | `ls <data> \| source /dev/stdin` | fixed 5afdd42 |
| C4 (question) | selftest env could carry TUTOR_DATA_DIR | fix (strip it) |
