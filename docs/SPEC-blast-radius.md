# SPEC: checks in proportion to the change (T153)

The parent asked for this on 2026-12-27: work out the blast radius first, run the related checks, and need no reviewer and fewer GitHub checks for a minor change. The goal is good PRs, quickly.
It replaces the rule in [plan-verification-guards](../tasks/plan-verification-guards.md) that selection never makes the full run smaller.

## 1. Where the time goes

A full local verify takes about 45 minutes. On GitHub (PR #49) the five mutation jobs took 12 to 29 minutes each and everything else together 14. Mutation testing covers
`shared/src/verify.ts`, `backend/src/brain/parse.ts`, the reading rules and about 30 files of the QA gate. It runs on every PR, also when none of those files changed.

## 2. Three levels

Code decides the level from the changed files. The highest matching row wins.

| Level | A change is at this level when |
|---|---|
| **Large** | it touches the calculator, the reply parser, the database schema or stored data, the voice relay or a provider, safety or config of secrets, `backend/src/test-config.ts`, `backend/src/trace/images.ts`, `backend/src/video/tasks.ts`, `deploy/`, dependencies, the QA gate, workflows, hooks or test configuration; **or** it deletes an evidence or verdict file, removes or renames a guard or a test, adds a focused/skipped test mode or option (`only`, `skip`, `todo`, `fails`) in any spelling (brackets, casts, aliases, a computed name, `t.skip()` inside a test, whatever the test function is called) or a non-plain test options object, gives a test function another name (a renamed or namespace import, a variable) so that its level cannot be proved, edits `tasks/acceptance.yaml` without solely adding valid new tasks, or edits `qa/src/guards/changes.ts`; **or** a path is not in the policy |
| **Medium** | everything else that changes behaviour: `backend/`, `shared/`, prompts, evals, routes, settings, a screen shared by several pages; a rule with its own seeded faults (for the web: `web/src/api.ts`, `web/src/photo-feedback.ts` and five files in `web/src/reading/`); `qa/evidence/T*.yaml`, `qa/verdicts/T*.json`, or adding at least one valid new task entry in `tasks/acceptance.yaml` (unique keys, existing entries intact and no removed lines); a CSS module with `composes: … from`, `@import`, `@value` or unproved scope; adding or changing `@ts-nocheck`, `@ts-expect-error`, `@ts-ignore` or `@vitest-environment` in an existing test; or an existing test's expectation changed, including text inside a template string; or more than 150 changed lines of product code; or agent instructions (`CLAUDE.md`, `AGENTS.md`, the verify skill) |
| **Small** | only documents, new tests without focus/skip flags, class-scoped module styles, or web code that reaches at most one page |

| | Small | Medium | Large |
|---|---|---|---|
| Static checks, type check, **all** unit tests, offline replays, build | yes | yes | yes |
| Browser journeys | those of the page it reaches; none for documents and tests only | all | all |
| Mutation tests (on GitHub; locally see section 8) | no | only the sets whose files, or whose own tests, changed | all |
| Independent reviewer and grade | no | yes | yes |
| Acceptance entry and evidence file | no | yes | yes |
| GitHub | the same selection; the mutation and grade jobs pass at once and say “not needed: small” | the same selection | everything |

All unit tests always run: they are quick, and the correction guards are proven from them.

## 3. Rules that keep it honest

C7 checks non-literal computed member access and destructuring on parameters of registered test callbacks, including aliases of those parameters and callbacks passed by name. Mutation selection recognizes the same test filenames as the static test policy.

1. **The policy comes from `main`** (`refs/remotes/origin/main` in full by default, so a local branch or tag named `origin/main` cannot shadow it), not from the PR, both on the machine and on GitHub. A PR cannot lower its own level. A separate parent-review floor (`qa/src/parent-review.ts`) outside `qa/src/blast/` reads changed paths (old and new names of moves, ignoring `diff.relative` and `diff.ignoreSubmodules`) directly from Git or GitHub and refuses parent-reviewed paths in `judgeMerge`, `confirmSmall` and `hosted-grade`, and raises Small to Large (keeping Medium as Medium) in `verificationInput` and hosted mutation selection, even if the classifier reports Small.
2. An agent can ask for a higher level (`--full`), never a lower one.
3. Unknown means Large: an unlisted path, no merge base, a parse failure, or an import that cannot be resolved, including in changed web tests and Medium web sources. An exact file takes precedence, and multiple fallback candidates (including a file and a directory index) leave the import unresolved.
4. “Which page does this reach” comes from the import graph (including CSS module `composes … from` edges; an unresolvable one is Large), followed through to the page files, and from the routes in the feature map; a test compares those routes with the addresses written in each journey, and after every browser run the pages in the real recordings are compared as well, so a page opened by a tap or inside a helper counts. Every test that ran must have a readable trace with an app address. An absent or unreadable trace, a trace with no app address, or a page missing from the map fails the run. No hand-kept list of components.
5. A report states its level, the reasons, what ran and what was left out and why. A left-out step is never shown as passed. `verify:done`, the grade, the hosted report and `merge:safe`
   work out the level again themselves and refuse a report that ran less than its level needs. Each required screenshot has a distinct path and is checked for a PNG signature.
6. **Safety net:** a full run on `main` every night on which something was merged. If it fails, the workflow fails visibly and names the merges since the last good run, and any direct commit.
7. Moved files count with their old and new path. Deleted files count.

## 4. Commands

- `npm run blast` prints the level, the reasons and the checks, in a second or two, without running them.
- `npm run verify` runs what the level needs. `npm run verify -- --full` runs everything. On `main` it is always full.
- `merge:safe`: a Small PR needs green checks and a clean merge, and no named task. For Medium and Large it keeps today's rules: they need the parent. The 400-line limit stays.
- `CLAUDE.md`, `docs/qa/trust-loop.md`, `docs/qa/independent-grade.md` and the verify skill describe the levels. The table “Which check when” stays.

## 5. Proof that it is safe enough

- The last 20 merged PRs are classified and listed in the evidence, with the reason for each level.
- Seeded faults, one per row: a broken calculator, a dropped guard, a schema change, a shared component that breaks a second page, a new unlisted folder, a PR that edits the policy to
  lower itself. Each is put at the right level or caught.
- This PR is Large by its own rule and by the old one, so it gets the full run and an independent reviewer.

## 6. Limits

The levels and static checks guard against mistakes and careless changes, not against someone who sets out to hide one; the parent's review and the nightly full run cover that.

- A Small change that breaks another page through the database, browser storage or CSS is not seen until the nightly run. Global styles and CSS module `composes: … from` therefore count as Medium.
- The parent-review floor runs from the PR's own checkout, so a PR that edits both the classifier and the floor is caught by the parent's review, not by code.
- Most tasks of the current plan are Medium or Large. They mainly save the mutation time.

## 7. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| LEVEL | every row of the first table gives its level, the highest wins, and unknown is Large | unit |
| REACH | a changed web file selects exactly the journeys of the pages that import it, directly or not | unit |
| SELECT | each level runs exactly the checks of the second table, locally and on GitHub | unit |
| TRUST | the policy is read from the base, a lower level cannot be requested, and a report that ran too little is refused by all four readers | unit |
| MERGE | `merge:safe` accepts a proven Small PR without a task and still sends Medium and Large to the parent | unit |
| NIGHT | the nightly full run starts only after a merge, and a failure names the merges since the last good run | unit |
| FAULTS | each seeded fault of section 5 lands where the section says | unit |
| H1 | the parent asked for the levels and the lighter review of small changes | human |

## 8. A local check in ten minutes (T181)

The parent asked for this on 2026-12-31. A full local check took 34 to 43 minutes, of which 28 to 36 were mutation tests. 21 of the last 25 merges touched none of the mutated files.

Who runs which mutants:

| | Local `npm run verify` | GitHub, on the PR | Nightly |
|---|---|---|---|
| Small | none | none | all |
| Medium | those of the touched files | the touched sets, as before | all |
| Large | those of the touched files | **all five parts, as before** | all |

- A file is touched when it changed, or its own test (`<name>.test.ts`) changed. Then exactly that file is mutated, with the configuration of its set. The reading set keeps its rule.
- Nothing touched: the step is left out with the reason. On Large it adds that GitHub runs every set before the merge.
- A file that affects every mutant (a Stryker or Vitest configuration, the lockfile, the list of parts) adds nothing locally. It makes the change Large, so GitHub runs everything.
- `npm run verify -- --full` and `main` run every set. A failed classification is Large, and then the local step runs every set too, because the touched files are not known. A page lookup that fails counts as a failed classification.
- The report names the level, the files mutated here and the sets that GitHub still has to run. `verify:done`, the grade, the hosted report and `merge:safe` work out the same selection and refuse a report that left out a touched file. The `test` step fails for any test file outside `qa/e2e/journeys/` with no row in `tests.json`, and the hosted report checks every `test:` line in changed `qa/evidence/T*.yaml` files read from the candidate commit.
- `merge:safe` still needs a successful `mutate-tutor` job. A Large PR is not ready for the merge before it.

What we give up: when a change elsewhere weakens the tests of a mutated file, we learn it on the PR and not on the Mac.

| ID | Yes if | Proof |
|---|---|---|
| FILES | a changed mutated file, or its own test, runs exactly its own mutants locally, at Medium and Large | unit |
| HOSTED | a Large PR runs all five parts on GitHub, Medium its touched sets, and `merge:safe` refuses a PR without a successful `mutate-tutor` | unit |
| PROOF | a report that left out a touched file, or ran another command, is refused by every reader; the right one is accepted | unit |
| FULL | `--full`, `main`, the nightly and a failed classification run every set | unit |
| REPLAY | the last 25 merges are listed with the old and the new local selection | unit |
| H1 | the parent put this task first on 2026-12-31 | human |

Before the merge, not graded: a Large change without mutated files verifies in ten minutes or less on the parent's Mac.

## 9. Browser tests in three groups (T182)

After T181 the journeys are the longest step: 5.4 to 5.9 of about 8 minutes, one file after the other. In a trial on 2026-12-31 three workers ran all 127 cases twice without a failure, in 2.6 minutes on a calm Mac and 4.4 beside a mutation run.

- Playwright runs three workers. The tests of one file stay together and in order. Playwright itself writes one report, so the readers of the report do not change.
- Each worker has its own fake server on its own free port, with its own fresh database. Nothing is shared between workers. The start check (`global-setup.ts`) asks every server who it is.
- `npm run verify` picks the free ports for all workers before it starts. Two checks at the same time never share one.
- With `QA_REUSE=1` there is one worker, because there is one running instance. `QA_WORKERS` can ask for fewer workers, never for more than three.
- On GitHub two workers run, because the machine has four processors.

| ID | Yes if | Proof |
|---|---|---|
| OWN | each worker drives its own fresh fake server, and the start check refuses a run when one of them is not | unit |
| ALL | the report holds every journey, step, screenshot and trace once, and a missing or failed one fails the run | unit |
| PORTS | the ports of one run are free and different, also when two runs start together | unit |
| STEADY | five full journey runs in a row pass with three workers | eval |
| H1 | the parent put speed first on 2026-12-31 | human |

Before the merge, not graded: a Large change without mutated files verifies in six minutes or less on a quiet Mac.
