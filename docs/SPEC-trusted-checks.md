# SPEC: checks we can trust, in 20 minutes (T180 to T183)

Accepted by the parent on 2026-12-31. Measurements and order: [plan](../tasks/plan-checks-errors-worksheets.md). Levels: [SPEC-blast-radius](SPEC-blast-radius.md).
This file details T180. T181 to T183 follow section 3A of the plan and get their details here before each starts.

## T180 GitHub and nightly runs that can be trusted

### 1. No test depends on how fast the machine is (CLOCK)

Today unit tests in `backend/`, `shared/` and `qa/src/deploy/` compare elapsed time with a limit. R399.7 asks for 200 ms and fails on GitHub at 250 ms.
There are three kinds, and each has its own replacement:

| Kind | Examples | Replacement |
|---|---|---|
| Speed of an algorithm | `added-questions-parts`, `notes-pick`, `keep`, `keep-rules`, `blank-agree`, `blank-format-parts` | The growth helper (below) |
| A wait must end | `speech` (stalled body), `teach/lookup`, `speak-stream-route` STOP, `health-wait`, `deploy/round3b` | Assert the outcome and, where it matters, that the wait was cut by its own limit (fake timers or an injected clock). A wait that never ends fails by the test's own timeout |
| A large table was quick | `calculator-table` | Drop the time assertion; the test timeout stays |

**Growth helper.** One helper measures CPU time of the current thread, not wall-clock time. It runs the work at size n and at 4n, takes the smallest of several repeats,
and raises n until the smaller run is long enough to measure. It fails when the time grows clearly faster than linear, and it has an upper limit so that an exponential case ends with a clear message.
The helper's own tests prove that a linear function passes and that a quadratic and an exponential one fail.
A work item that is quadratic by design and bounded by its input limit states its allowed growth and why.

**Check C11** refuses a new comparison of elapsed time in a test (`Date.now()`, `performance.now()` or a local alias, subtracted and compared in an `expect` or a condition), except in the helper and in `*.growth.test.ts` files that use CPU time.
`question-list-random.test.ts` uses the clock only to decide how long to search; it changes to a fixed number of rounds.

No existing assertion about a result is removed. Guard keys and test titles stay as they are in the agent's commits.

### 2. Linux runners (LINUX, NIGHT)

- `verify-tutor` runs on `ubuntu-24.04` with `zsh`, `poppler-utils`, a Chinese font package, installed Chrome and Playwright's `ffmpeg`. `TMPDIR` is `runner.temp`, as in the mutation jobs. Node, permissions, pinned actions, commit checks and time limits stay.
- The nightly uses the same shape as a PR: find merges, then verify and the five mutation parts side by side, then mark the commit as good only when every one of them passed. It always runs everything, whatever the policy says. Its report checker runs with `--full`, so a Small or Medium report fails even when the nightly compares a commit with itself. When it fails it still names the merges since the last good run.
- Job names required by `merge:safe` stay the same.
- Code or a test that assumes a Mac is repaired in the code or test, never by leaving the test out. The one existing exception stays: byte-for-byte font regeneration (`TUTOR_SKIP_SYNTHETIC_GEN`), which the local check runs.

### 3. The log says what failed (SAY)

The end of a hosted run and `$GITHUB_STEP_SUMMARY` begin with the names of the failed steps, tests (file and title) and journeys, at most 20 with "and n more".
"missing or invalid verification level, commit, or report results" is replaced by what is missing. A failed step is reported as a failed step, not as a missing result. The hosted report checker also treats a missing, non-array, empty, malformed or failing `tests.json` or one that did not run as a failure, while listing each failed test once inside the 20-line cap.

### 4. One retry for a hosted journey, never hidden (FLAKY)

On GitHub only, a failed journey may run once more. If it then passes, the run passes, and the journey is listed as **flaky** with its first error in the report and the summary.
Locally there is no retry. A journey that fails twice fails the run. Required steps, screenshots and traces come from the attempt that passed.

### Acceptance

| ID | Yes if | Proof |
|---|---|---|
| CLOCK | C11 is clean on the repository and catches each seeded form; the helper passes linear work and fails quadratic and exponential work | unit |
| LINUX | the workflow test fixes runners, packages, environment and job names, and nothing Mac-only is left in the hosted steps | unit |
| SAY | a seeded failed test, journey and step are each named in the first lines of the summary | unit |
| FLAKY | pass on retry is flaky and visible, two failures fail, and there is no retry locally | unit |
| NIGHT | the nightly runs everything, marks a commit only when every job passed, and names merges on failure | unit |
| H1 | the parent chose Linux on 2026-12-31 | human |

### Before the merge

Three hosted runs of the finished branch must agree with the local run. This was criterion RUNS. The parent moved it out of the grade
on 2026-12-31: a hosted run needs a push, and a push needs a grade with every criterion met. The runs are listed on the PR, and the
parent does not merge before all three agree.
