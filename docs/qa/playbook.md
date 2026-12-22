# A verification playbook for agent-built software

Corrections are now guards in code (section 5). [corrections.md](corrections.md) is frozen: do not add rows.

Start with a failure that would matter to a user. Write down what the user does, what should change,
what must stay untouched and how another person could tell. Those four answers give you a first test
and a review brief. Apply the five rules below to that one workflow before expanding coverage.

## A worked example

Suppose a receipt reader copies an amount incorrectly. A user corrects it before submitting the claim.
Another receipt really does exceed the limit. Keep both examples in the same test.

| Decision | What to record |
|---|---|
| Expected result | The saved claim contains the corrected amount exactly once. Only the second receipt shows a warning. |
| Strongest available check | Compare the final stored amount with the typed amount and calculate the limit in code. Use independent labels to evaluate the reader. |
| Safe setup | Generate both receipts. Start with an empty test account and a simulated payment service. |
| Evidence | Capture the confirmation screen, the submitted request and the final record. Check that no write occurred before confirmation. |
| Negative control | Attach the first warning to the second receipt. The test must fail on the warning text even if the warning count is right. |
| Human decision | Ask a reviewer whether the warning is understandable and who may authorize a real payment. |

This is the same test design as the [reading correction journey](../../qa/e2e/journeys/j2-correct.spec.ts).
Keeping a genuine mistake visible makes it possible to catch a stale explanation.

## 1. Require evidence for each claim

**Why.** A passing build can coexist with a broken workflow. A screenshot cannot establish what was saved.
Make the acceptance criterion precise enough to choose the evidence before implementation starts.

**How.** Give each criterion an ID, an owner and one observable result. Choose the strongest practical check.

| Claim | Evidence to request |
|---|---|
| A calculation or state transition is correct | A named test with a counterexample that failed before the fix |
| A request changed persistent state | A captured request, response and read-back, or the command output and expected exit code |
| A person can complete a flow | A named step in a passing browser journey, with a trace or video for transitions |
| A model improved | A comparable set of cases, reference results, error counts and a baseline comparison |
| A reviewer challenged the change | A findings table with a fix, a reason for rejection or an explicitly accepted follow-up |
| A subjective or sensitive decision is acceptable | The decision maker's dated sign-off on exactly what they inspected |

Run the complete gate on a clean revision. Record the revision, results, failed or skipped steps and paths
to artifacts. Recheck after changes. If reusing a costly capture, identify the files it depends on and
invalidate it when they change. Report pending human decisions separately.

**Here.** [The runner](../../qa/src/verify.ts) executes the [ordered checks](../../qa/src/steps.ts).
[Evidence rules](../../qa/src/evidence.ts) and [task ownership](../../qa/src/task-window.ts) connect
[a task's criteria](../../qa/evidence/T45.yaml) to the run. Inspect command exits and eval verdicts yourself.
The current gate checks freshness and references but cannot establish every claim from a log's contents.

## 2. Exercise the product as a user would

**Why.** A correct function can receive the wrong input. A screen can show success before the server saves
anything. Launching a built application exposes mistakes in routing, timing, storage and integration.

**How.** Map the five to ten most important workflows. For each, name the starting state, actions, final state,
forbidden side effects and evidence. Keep an explicit list of uncovered routes. Inject substitutes at paid
or destructive boundaries and exercise the real application between them. Confirm the identity of the test
server before writing. Test a correction, a retry and a second run with existing data. Remove only records
the test created. Check the result at representative screen sizes and on the actual device when behavior
depends on its hardware or browser.

**Here.** The [feature map](../../.claude/skills/verify-tutor/features/README.md) and
[coverage check](../../qa/src/checks/coverage.ts) inventory paths. The [test server](../../qa/e2e/server.ts)
uses temporary storage and scripted providers. The [identity check](../../qa/e2e/global-setup.ts) runs before
the journeys. [The print test](../../qa/e2e/journeys/j3-practice.spec.ts) checks the rendered PDF.
[The comparison test](../../qa/e2e/journeys/j10-lab-two-step.spec.ts) checks two different orders of the same
data on desktop and phone. A listed route still needs assertions on the behavior it promises.

## 3. Give the grader an independent way to disagree

**Why.** A builder can misunderstand a requirement and encode the same misunderstanding in its tests.
A second reading of the original requirement, or a deliberately broken implementation, tests that assumption.

**How.** For risky work, have someone else specify acceptance cases before the change. Give the reviewer
the criteria, diff and evidence without the builder's conclusions. Ask which test would stay green if the
implementation were wrong. Require a reproducible counterexample for each significant finding.

Change a branch condition or a comparison in an isolated copy. Check that a specific test fails for the
expected reason. Also seed known failures in the whole workflow. A setup error, missing patch or unrelated
failure cannot count as a catch.

**Here.** Use the [review brief](../../qa/prompts/review.md), [mutation configuration](../../shared/stryker.config.json)
and [seed verdicts](../../qa/src/selftest.ts). The [finding ledger](T57-triage.md) records the outcome of
two reviewers reading the same work. **External reviews are suspended** until stronger filesystem isolation
is verified. The [local prompt command](../../qa/src/review-codex-cli.ts) supports preparation only.

### When the output varies

Use a deterministic calculation where one exists, independent reference labels for recognition, a calibrated
rubric for language quality and a person for taste or trust. Measure harmful mistakes alongside a countermeasure.
A system can reduce unconfirmed errors by asking about every answer. Track the confirmation rate too.

Replay recorded responses to isolate changes in parsing and scoring. For a live comparison, get a budget
approved first, hold the cases and settings constant, bypass caches and repeat each case. Report failed calls,
missing cases and variability alongside the mean. Decide thresholds before seeing the candidate. Keep a
noisy or uncalibrated measure advisory.

**Here.** [Metrics](../../qa/src/evals/metrics.ts), [baseline comparison](../../qa/src/evals/baseline.ts) and
[thresholds](../../qa/src/evals/gates.ts) distinguish replay from live measurements. The
[judge calibration](../../qa/src/evals/judge.ts) checks agreement beyond chance and how many human rejections
the judge detected. A judge that agreed on 74 of 88 decisions missed all five human rejections and remains
[report-only](../../qa/evidence/logs/T53b-judge-live-replay.txt).

## 4. Reserve human approval for consequential actions

**Why.** A revert cannot recover information already disclosed or money already spent. A green test can also
hide a weakened threshold. Identify these decisions before automating repetitive work.

**How.** List the data, money, release authority and acceptance standards at risk. Put controls at the point
of action and test both a refusal and a legitimate operation. Give automated runs temporary storage and
synthetic inputs. Keep credentials and private records outside source control. Check accumulated spending
before every request, including retries. A request already in flight can exceed a budget. Ask the owner to
approve changes to thresholds, real spending, publication and deployment separately.

**Here.** The [command classifier](../../qa/src/commands.ts), [staged-content hook](../../qa/src/hooks/pre-commit.ts),
[runtime checks](../../backend/src/safety.ts) and [budget check](../../qa/src/evals/budget.ts) protect different
boundaries. Verify the hook path in each checkout. [Merge rules](../../qa/src/merge.ts) keep changes with
human criteria out of automatic merging, even after sign-off. The [remaining limitations](T57-triage.md#follow-ups-reserved-for-separate-review)
include inherited spend permission and empty CI results.

## 5. Turn corrections into repeatable checks

**Why.** A note from one conversation is easy to lose. A regression test gives the next contributor the exact
input, the expected behavior and a way to reproduce the error.

**How.** Reproduce the smallest failing example. Prefer eliminating the invalid state through design, then
types, a static check, a behavioral test or a documented human decision. Keep one nearby case that should
still work. Run both before and after the fix. Link the correction to its enforcement point. Review that
link when code moves or a check is removed.

**Here.** A correction is a test with a guard: `it('title', { meta: { guards: ['R111.1'] } }, fn)`.
`npm run guards` lists them and `npm run guards -- --next` gives the next number. A test whose title is built
(`it.each`, a loop) also lists its exact titles in `cases`. A static check carries `guards` on its `Check` object.
[C5](../../qa/src/checks/corrections.ts) fails when a guard the reviewed base had is gone or moved. The
[page-call tests](../../qa/src/checks/ledger.test.ts) include examples of both invalid calls and ordinary
methods that must remain valid.

## Run a retrospective

After a milestone, compare first-attempt outcomes, reviewer findings and defects discovered after completion.
Keep unknowns visible. Count repeated observations separately from unique defects. Pick one recurring failure
and add a counterexample to the next cycle.

The [scorecard](scorecard.md) illustrates two lessons. A failed typecheck was once hidden by a successful
output filter. Preserve the original command's exit status. A coverage check broke an existing test before
the first clean commit. Preserve documented earlier failures when reconstructing history.
The [generator](../../qa/src/scorecard.ts) counts only explicitly tagged escapes. A zero count says how many
were tagged, even when other evidence shows that bugs escaped.

For a new project, start with a safe launch command, a single workflow like the example above and one
deliberate failure. Expand only after another person can reproduce the result from a clean checkout.
The [QA guide](../../qa/README.md) gives the commands for this repository.
