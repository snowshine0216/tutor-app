# Tutor verification and publication

Before implementation, register the approved IDs and proof kinds in [tasks/acceptance.yaml](../../tasks/acceptance.yaml). See [the independent grade protocol](independent-grade.md) for review boundaries. A passing machine check can still have outstanding owner criteria.

## Local checks

Run `npm run check:fast` from an installed checkout. This runs the repository checks, type checks, shared tests and a focused QA selection. It does not write a full verification report. On a clean implementation commit run `npm run verify`, then `npm run verify:done -- T103` for task evidence and [the independent grade protocol](independent-grade.md) for closure. Missing authorization or trust leaves the affected stage unproven.

- A report-only comparison against the shared trust-loop policy (`npm run checks:plan`, `npm run checks:verify`) is described in the [verify-tutor recipe](../../.claude/skills/verify-tutor/SKILL.md#trust-loop-comparison-report-only). It does not replace these gates. The shared trust-loop `run`/`verify` gate (and `npm run checks:plan` / `checks:verify`) is report-only for Tutor until `fuzz` has a native command in `.trust-loop/adapter.json`; its FAIL/UNPROVEN result is reported separately and does not block closure, while `npm run verify`, `verify:done` and `merge:safe` remain the blocking gates.
- A correction is a test (or a static check) with a guard key `R<n>.<k>`. C5 compares the guards with the merge base of `HEAD` and `origin/main`: a guard may not be removed, moved or renamed without an entry in [changes.ts](../../qa/src/guards/changes.ts), which the parent commits. Without a base it is UNPROVEN and fails.
- The full run reads the keys from source and from the Vitest reports. Each key needs exactly its declared cases, each passing once, in the declared file. A check key needs that check's own recorded run (`checks.json` in the run folder). `corrections.json` holds the outcome per key.
- Regenerate `qa/feature-map.yaml` with `npm run feature-map` after adding cases or changing recipes. Browser cases use literal titles beginning with their journey ID. `viewportStep` records independent 1280 and 390 pixel evidence. The full runner requires the exact cases, steps and screenshot files. An omitted sibling case cannot be covered by a second case sharing the same ID.
- The four offline reports in the run directory contain the scripted reading result and replayed grading, practice and worksheet results. The mandatory step checks snapshot identity, zero spend, the exact recorded cases, model and effort, absence of execution errors, and all five scripted assertion groups. Inspect model findings separately. Historical grading misses and practice quality findings are not approval of a new model or baseline.
- `npm run verify:selftest` first requires full passing verification of the current clean commit. Each fault is injected only in its own disposable checkout. After the designated step fails, remaining expensive stages can be marked skipped for that negative probe. Skipped stages cannot count as a catch. The failure must name the expected defect.
- Type checking adds return and switch checks throughout the project and checked indexing for shared production code. C9 examines static imports, literal dynamic imports, re-exports and named declarations in the application. It retains [known export candidates](../../qa/unused-exports.txt) pending individual review. Tests may be consumers. Namespace usage, computed paths and framework discovery limit what this check can infer. Review baseline changes separately.

## Hook installation and recovery

The tracked hooks are inactive in a new clone until `npm run setup:hooks` sets the local repository's relative hooks path. That setting is shared by linked worktrees. Inspect `git config --show-origin --get core.hooksPath` and existing hooks first. Migrate a shared checkout only with authority. Each worktree needs its own installed dependencies. The pre-push hook requires the checked-out tip, a known task named in commit subjects since `origin/main`, clean local evidence and a signed grade for each task. Keep the signatures outside the repository. The hook is an early warning. Hosted verification must repeat the checks independently of any local hook.

Record the previous hooks path before installation. If installation fails, restore that setting and verify the original checks. Never bypass a failing check to publish. No setup command should run in the primary family checkout as part of a trial.

## Proposed hosted policy — owner activation pending

1. Review the workflow, harness, grade verifier, tests and fixture changes. Protect those paths with owner review and a trusted required workflow or equivalent policy outside the PR. A workflow that a contributor can replace cannot protect its own integrity.
2. Commit each task's unsigned schema-1 reviewer statement (`{ "statement": {...} }`) as a grade-only tip commit touching only `qa/verdicts/<task>.json`, bound to the parent implementation SHA. It proves what was reviewed, not who reviewed it; no key or signature is used and `TUTOR_GRADE_PUBLIC_PEM` is not read. The reviewer id is the statement's own self-declared `reviewer.id`; the check only guarantees it differs from the builder id. `TUTOR_BUILDER_ID` and `TUTOR_SIGNED_GRADES` are optional overrides. Both the local pre-push hook and the hosted `grade-tutor` job fail closed when the committed verdict is missing or does not match.
3. Hosted `verify-tutor` runs on GitHub's `macos-15` runner with Node 24.19.0, Chrome, `poppler` (`pdfinfo`/`pdftotext`), and Playwright `ffmpeg`, with a limit of 60 minutes (T114). Because GitHub's hosted `macos-15` image does not include Apple's on-demand Chinese MobileAsset fonts (`/System/Library/AssetsV2/`), `verify.yml` sets `TUTOR_SKIP_SYNTHETIC_GEN=1` so hosted CI runs all 8 committed-set SHA-256 `MANIFEST.json` and truth checks with zero skipped tests while `make-set.py` byte-for-byte regeneration remains mandatory in local `npm test` and `npm run verify`. Do not change golden images to fit a runner. The workflow uses read-only permissions, no persisted checkout credentials, no live model configuration and no upload of private browser evidence.
4. Configure the `tutor-approval` environment to require the owner, including a decision on self-approval for a single-owner project. Require pull requests targeting main, current changes, resolved threads and all three jobs from the approved workflow with bypass disabled. Verify owner enforcement beyond the job name. A plain environment name alone cannot establish that review happened.
5. Test a clean candidate, stale grade, missing grade, skipped check and unapproved environment on an authorized PR. Verify the workflow and exact SHA via the read-only dry run. Keep local merge readiness blocked if the workflow cannot be established. Protected merge, deploy and family restart each retain their existing authorization requirements.

If a new policy prevents recovery, keep publication paused. Use a reviewed revert to restore the prior workflow. The owner must authorize any temporary ruleset exception or key rotation and verify reinstatement. No hosted settings were installed by writing this plan.

## Claude pre-write context acknowledgement (CTX2)

The hook renders each brief once and claims its key exclusively in the private cache. Delivery counts when the
synchronous write of the complete denial JSON to stdout returns. The hook cannot observe whether the model read it.
Only then does it atomically rename a temporary file containing the matching brief digest over the pending record.

Delivery is at least once on retry. A crash between stdout and acknowledgement can cause an extra denial.
While a pending claim is at most 30 seconds old, another hook allows the parallel write with a note on stderr.
This race also applies immediately after a crash. Once the claim expires the next write retries delivery.
Empty, malformed and mismatched records are reclaimable immediately.
