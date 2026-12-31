# Tutor verification and publication

Before implementation, register the approved IDs and proof kinds in [tasks/acceptance.yaml](../../tasks/acceptance.yaml). See [the independent grade protocol](independent-grade.md) for review boundaries. A passing machine check can still have outstanding owner criteria.

## Local checks

Run `npm run check:fast` from an installed checkout. This runs the repository checks, type checks, shared tests and a focused QA selection. It does not write a full verification report. On a clean implementation commit run `npm run verify`, then `npm run verify:done -- T103` for task evidence and [the independent grade protocol](independent-grade.md) for closure. Missing authorization or trust leaves the affected stage unproven.

- A report-only comparison against the shared trust-loop policy (`npm run checks:plan`, `npm run checks:verify`) is described in the [verify-tutor recipe](../../.claude/skills/verify-tutor/SKILL.md#trust-loop-comparison-report-only). It does not replace these gates. The shared trust-loop `run`/`verify` gate (and `npm run checks:plan` / `checks:verify`) is report-only for Tutor until `fuzz` has a native command in `.trust-loop/adapter.json`; its FAIL/UNPROVEN result is reported separately and does not block closure, while `npm run verify`, `verify:done` and `merge:safe` remain the blocking gates.
- A correction is a test (or a static check) with a guard key `R<n>.<k>`. C5 compares the guards with the merge base of `HEAD` and `origin/main`: a guard may not be removed, moved or renamed without an entry in [changes.ts](../../qa/src/guards/changes.ts), which the parent commits. Without a base it is UNPROVEN and fails.
- The full run reads the keys from source and from the Vitest reports. Each key needs exactly its declared cases, each passing once, in the declared file. A check key needs that check's own recorded run (`checks.json` in the run folder). `corrections.json` holds the outcome per key.
- Regenerate `qa/feature-map.yaml` with `npm run feature-map` after adding cases or changing recipes. Browser cases use literal titles beginning with their journey ID. `viewportStep` records independent 1280 and 390 pixel evidence. The full runner requires the exact cases and steps, a distinct path and PNG signature for every required screenshot, and a readable trace with at least one app address per test that ran. An omitted sibling case cannot be covered by a second case sharing the same ID.
- The four offline reports in the run directory contain the scripted reading result and replayed grading, practice and worksheet results. The mandatory step checks snapshot identity, zero spend, the exact recorded cases, model and effort, absence of execution errors, and all five scripted assertion groups. Inspect model findings separately. Historical grading misses and practice quality findings are not approval of a new model or baseline.
- `npm run verify:selftest` first requires full passing verification of the current clean commit. Each fault is injected only in its own disposable checkout. After the designated step fails, remaining expensive stages can be marked skipped for that negative probe. Skipped stages cannot count as a catch. The failure must name the expected defect.
- Type checking adds return and switch checks throughout the project and checked indexing for shared production code. C9 examines static imports, literal dynamic imports, re-exports and named declarations in the application. It retains [known export candidates](../../qa/unused-exports.txt) pending individual review. Tests may be consumers. Namespace usage, computed paths and framework discovery limit what this check can infer. Review baseline changes separately.

## Blast radius

`npm run blast` describes the worktree selection. `npm run verify` executes that selection and records its level, reasons,
run steps, and omissions. `--full` raises it to Large. The policy and Small journey routing come from the Git comparison
base. A candidate that adds or edits the policy cannot use its changes for its own selection. Missing or invalid base
information makes the change Large. Unresolved or ambiguous imports in changed web sources, including tests and Medium files, also make the change Large. Main always runs full verification.

| Level | Required in addition to checks, typecheck, all unit tests, offline replay and build |
|---|---|
| Small | Journeys for the one reached page, when present. A clean passing run is enough to use `verify:done` and pre-push without a task. |
| Medium | All journeys, mutants of touched files locally (touched sets on GitHub), task acceptance evidence and an independent reviewer. |
| Large | All journeys, mutants of touched files locally (all five mutation parts on GitHub), task acceptance evidence and an independent reviewer. |

Reports identify skipped steps and skipped browser and mutation work, naming both files mutated locally and sets GitHub still runs. On `--full`, `main`, the nightly run and a failed classification, local verification runs every mutation set. Evidence readers recompute the minimum from Git
using `refs/remotes/origin/main` in full by default (so a local branch or tag named `origin/main` cannot shadow it),
including the required commands and journey cases. They check screenshot paths and PNG signatures where run files are available. A mismatch fails. A separate parent-review floor
([`qa/src/parent-review.ts`](../../qa/src/parent-review.ts), outside `qa/src/blast/`) reads changed paths—including both
old and new names of a move, ignoring `diff.relative` and `diff.ignoreSubmodules`—directly from Git or GitHub, never from
the classified level. It applies to every PR: `judgeMerge` refuses parent-reviewed paths even with a verification proof,
`confirmSmall` returns false, `hosted-grade` never skips with “not needed: small”, and `verificationInput` (including
working-tree changes when `working` is set) and hosted mutation selection raise Small to Large (naming the path) while
keeping Medium as Medium. What remains is that the floor itself runs from the PR's own checkout, so a PR that edits both
the classifier and the floor is caught by the parent's review, not by code.
Evidence (`qa/evidence/T*.yaml`) and verdicts (`qa/verdicts/T*.json`) are Medium (deleted files are Large), and
`tasks/acceptance.yaml` is Medium only when lines are solely added and both YAML versions parse with unique keys and
differ only by the addition of at least one valid new task ID. Comment-only edits are Large. The report-only trust-loop comparison still expects a
full native report. `merge:safe` recomputes against the PR's Git base and checks the exact head, clean local and hosted
results, mergeability and the 400-line limit. Medium and Large go to the parent.

## Hook installation and recovery

The tracked hooks are inactive in a new clone until `npm run setup:hooks` sets the local repository's relative hooks path. That setting is shared by linked worktrees. Inspect `git config --show-origin --get core.hooksPath` and existing hooks first. Migrate a shared checkout only with authority. Each worktree needs its own installed dependencies. The pre-push hook requires the checked-out tip and clean local evidence. Medium and Large also need a known task named in commit subjects since `origin/main` and an unsigned schema-1 reviewer statement for each task. Publish the statements in a grade-only tip commit under `qa/verdicts/`. The hook is an early warning. Hosted verification must repeat the checks independently of any local hook.

Record the previous hooks path before installation. If installation fails, restore that setting and verify the original checks. Never bypass a failing check to publish. No setup command should run in the primary family checkout as part of a trial.

## Proposed hosted policy — owner activation pending

1. Review the workflow, harness, grade verifier, tests and fixture changes. Protect those paths with owner review and a trusted required workflow or equivalent policy outside the PR. A workflow that a contributor can replace cannot protect its own integrity.
2. Commit each task's unsigned schema-1 reviewer statement (`{ "statement": {...} }`) as a grade-only tip commit touching only `qa/verdicts/<task>.json`, bound to the parent implementation SHA. It proves what was reviewed, not who reviewed it; no key or signature is used and `TUTOR_GRADE_PUBLIC_PEM` is not read. The reviewer id is the statement's own self-declared `reviewer.id`; the check only guarantees it differs from the builder id. `TUTOR_BUILDER_ID` and `TUTOR_SIGNED_GRADES` are optional overrides. Both the local pre-push hook and the hosted `grade-tutor` job fail closed when the committed verdict is missing or does not match.
3. Hosted `verify-tutor` runs on GitHub's `ubuntu-24.04` runner with Node 24.19.0, `zsh`, `poppler-utils` (`pdfinfo`/`pdftotext`), `fonts-noto-cjk`, `zip`, `unzip`, Chrome (using pre-installed `google-chrome` or installing via Playwright), and Playwright `ffmpeg`, with a limit of 60 minutes (T114, T180). It sets `TMPDIR` to `runner.temp` so look-alike data folders left in `/tmp` do not trip the bash guard, clears `qa/runs/latest`, runs `verify` with `QA_MUTATE_ELSEWHERE=1` (skipping only `mutate`, never valid as local evidence) and requires exit code 1 (T119). Then `qa/src/hosted-report-cli.ts` recomputes the PR level against its Git base, checks the clean SHA, steps, omissions and expected journeys, reports exact missing/invalid fields or failed steps (never a vague invalid-report line), and writes failed steps, tests (`file :: title`) and journeys (capped at 20 with `and n more`) to the end of the log and `$GITHUB_STEP_SUMMARY`. On GitHub (`GITHUB_ACTIONS=true`) only, Playwright retries a failed journey once; a journey that passes on retry is marked flaky with its first error in both the report and the summary, and its steps, screenshots and trace come solely from the passing attempt. An externally delegated mutation step makes the hosted report incomplete as local proof. Mutation testing runs in five `ubuntu-24.04` matrix jobs `mutate-part (rest|qa-1|qa-2|qa-3|qa-4)` (each 60 minutes, `fail-fast: false`, installing `zsh` with `apt-get` before running `npm ci --ignore-scripts`, setting `TMPDIR` to `runner.temp`, and running `npm run -s mutate:part -- <part>`), moved off `macos-15` because GitHub has too few Mac runners (T122), and gated by `mutate-tutor` (`ubuntu-latest`, `permissions: {}`, 5 minutes), which succeeds only when every part succeeded. The fixed five-job matrix is retained by R296.3. Each part recomputes the selection from the base and executes only its affected sets. The three suites inside `rest` are selected separately. On Small, the mutation and grade runners report “not needed: small” after setup. Because GitHub's hosted Linux image does not include Apple's on-demand Chinese MobileAsset fonts (`/System/Library/AssetsV2/`), `verify.yml` sets `TUTOR_SKIP_SYNTHETIC_GEN=1` so hosted CI runs all committed-set tests and omits only `make-set.py` byte-for-byte regeneration, which remains mandatory in local `npm test` and `npm run verify`. Do not change golden images to fit a runner. The workflow uses read-only permissions, no persisted checkout credentials, no live model configuration and no upload of private browser evidence.
4. Configure the `tutor-approval` environment to require the owner, including a decision on self-approval for a single-owner project. Require pull requests targeting main, current changes, resolved threads and all four required jobs (`verify-tutor`, `mutate-tutor`, `grade-tutor`, `approve-tutor`) from the approved workflow with bypass disabled. Verify owner enforcement beyond the job name. A plain environment name alone cannot establish that review happened.
5. Test a clean candidate, stale grade, missing grade, skipped check and unapproved environment on an authorized PR. Verify the workflow and exact SHA via the read-only dry run. Keep local merge readiness blocked if the workflow cannot be established. Protected merge, deploy and family restart each retain their existing authorization requirements.

R275.9 fixes `approve-tutor` to the `tutor-approval` environment for all pull requests, and that stays. The environment had
no protection rules when checked on 2026-12-27, so the job passes by itself at every level and a Small PR waits for nobody.
If the owner later adds a required reviewer there, Small PRs wait for that approval too.

The scheduled workflow (`verify-nightly.yml`) runs on `ubuntu-24.04` with the same split shape as a PR (T180): `preflight` checks main's first-parent history for new merge commits or GitHub squash subjects; when there are new merges, `verify` runs full verification (`--full`, with a 150-minute step timeout inside a 180-minute job timeout) and `hosted-report-cli.ts` in parallel with the five full `mutate-part` matrix jobs. The `record` job lists every merge since the last known good run (recomputed from `LAST_GOOD_SHA` on the fresh runner) and fails if `verify` or any mutation part did not succeed; it writes and caches the passing SHA in the main-scoped Actions cache only when both `verify` and all five mutation parts succeeded. If that record is unavailable, the workflow falls back to the parent of its installation commit and may recheck earlier merges. The cache contains one commit ID. An unexplained main advance without a recognized merge fails visibly. [GitHub Actions cache scope and eviction](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching)

If a new policy prevents recovery, keep publication paused. Use a reviewed revert to restore the prior workflow. The owner must authorize any temporary ruleset exception or key rotation and verify reinstatement. No hosted settings were installed by writing this plan.

## Claude pre-write context acknowledgement (CTX2)

The hook renders each brief once and claims its key exclusively in the private cache. Delivery counts when the
synchronous write of the complete denial JSON to stdout returns. The hook cannot observe whether the model read it.
Only then does it atomically rename a temporary file containing the matching brief digest over the pending record.

Delivery is at least once on retry. A crash between stdout and acknowledgement can cause an extra denial.
While a pending claim is at most 30 seconds old, another hook allows the parallel write with a note on stderr.
This race also applies immediately after a crash. Once the claim expires the next write retries delivery.
Empty, malformed and mismatched records are reclaimable immediately.
