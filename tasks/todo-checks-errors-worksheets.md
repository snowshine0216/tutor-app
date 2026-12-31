# Tasks: faster checks, clear error messages, saved worksheets (T180 to T187)

Plan: [plan-checks-errors-worksheets](plan-checks-errors-worksheets.md). Accepted by the parent on 2026-12-31. Criteria are registered in `tasks/acceptance.yaml` when a task starts.
Every task starts with a failing test and ends with `npm run verify` and `npm run verify:done -- <task>`.

## Part A: checks

- [ ] **T180 GitHub and nightly runs that can be trusted** · needs D2
  - [ ] Journey failures of runs 52678305638, 52637011240 and 52843776427: only J26 j (double tap on 放进日记) can still be read; the other logs, and the nightly mutation error of 2026-12-29, were cut off by a fault repaired in T155
  - [x] Replace wall-clock limits in backend and shared unit tests with growth checks, starting with R399.7; static check against new ones
  - [x] Run `verify-tutor` and the nightly on `ubuntu-24.04` (Chrome, poppler, ffmpeg, a Chinese font); the nightly uses the same jobs as a PR, always complete
  - [x] Print failed tests and journeys first in the job summary; one hosted journey retry, listed as flaky
  - Accept: from [SPEC-trusted-checks](../docs/SPEC-trusted-checks.md): CLOCK no unit test depends on the speed of the machine, C11 stops new ones and the growth helper catches quadratic and exponential work (unit); LINUX verify runs on Linux with everything it needs and nothing Mac-only (unit); SAY failed tests, journeys and steps are named first (unit); FLAKY one hosted retry, always shown as flaky (unit); NIGHT the nightly runs everything and marks a commit only when every job passed (unit); H1 the parent chose Linux (human)
  - Before the merge, not graded (parent, 2026-12-31): three hosted runs on the PR agree with the local run
  - Files: `.github/workflows/*.yml`, `qa/src/hosted-report*.ts`, `qa/e2e/playwright.config.ts`, a new check in `qa/src/checks/`, the affected tests
  - [ ] Follow-ups from the grade: J26 retry starts from the diary the first attempt saved (isolate or reset its dates); C11 misses `=== 0`, `+ 1` after the subtraction and test files under `qa/src/checks/`; no test fails when `&&` and `||` are swapped in the nightly's record conditions, when the first error disappears from the hosted summary, or when the flaky list is not printed on success. The growth helper passes when the CPU clock stands still only during the second, larger measurement (`shared/src/test-growth.ts`).

- [x] **T181 A local check in ten minutes** · needs T180 · first priority (parent, 2026-12-31)
  - [x] The local check runs the mutants of the touched files only, at every level; GitHub still runs every set of a Large PR before the merge
  - [x] The report names what GitHub still has to run; every reader of a report works out the same selection
  - Accept: from [SPEC-blast-radius](../docs/SPEC-blast-radius.md) section 8: FILES a changed mutated file, or its own test, runs exactly its own mutants locally (unit); HOSTED a Large PR still runs all five mutation parts on GitHub, and `merge:safe` still needs them (unit); PROOF a report that left out a touched file is refused by every reader (unit); FULL `--full`, `main` and the nightly still run everything (unit); REPLAY the last 25 merges are listed with the old and the new selection (unit); H1 the parent put this first (human)
  - Before the merge, not graded: a Large change without mutated files verifies in ten minutes or less on this Mac
  - Files: `qa/src/blast/{mutations,selection,plan,report-proof}.ts`, `qa/src/mutation-part-cli.ts`, `docs/SPEC-blast-radius.md`, `docs/qa/trust-loop.md`
  - [ ] Follow-up: a hosted report that defers mutation still prints "Mutated locally"
  - [ ] Follow-up: the local report lists the seven GitHub sets again as outside scope
  - [ ] Follow-up: the replay table shows path-only results for PRs 54 and 51, where the base had no policy and the planner would run everything
  - [ ] Follow-up: clearing `selection.mutations` alone in a report is not refused (the command is)
  - [ ] Follow-up: `verificationInput` with an explicit candidate does not treat `main` as full
  - [ ] Follow-up: `replay.test.ts` passes with a wrong commit id in its table
  - [ ] Follow-up: no test fails when `verify.ts` stops calling the missing-test-file check
  - [ ] Follow-up: a change that is Large by path and also breaks a web import does not run every set locally (GitHub does)
  - [ ] Follow-up: a Medium report leaves out "Mutated locally" when GitHub runs the same sets
  - [ ] Follow-up: (T180) no test fails when the growth helper uses the wall clock by default, or when the nightly record step loses its `exit 1`

- [ ] **Checkpoint 1:** the parent compares the selection of ten PRs with the old rule

- [x] **T182 Browser tests in three groups** · needs T181
  - [x] Three Playwright workers, each with its own server, port and database; one worker when a running instance is reused
  - Accept: from [SPEC-blast-radius](../docs/SPEC-blast-radius.md) section 9: OWN each worker drives its own fresh fake server and never another one (unit); ALL the report still holds every journey, step, screenshot and trace exactly once, and a missing or failed one fails the run (unit); PORTS two checks at the same time never share a port (unit); STEADY five full journey runs in a row pass (eval); H1 the parent put speed first (human)
  - Before the merge, not graded: a Large change without mutated files verifies in six minutes or less on a quiet Mac
  - Files: `qa/e2e/{playwright.config,global-setup}.ts`, `qa/src/verify.ts`

- [ ] **T188 Fewer Large changes, and no two heavy checks at once** · needs T182
  - [ ] Journey specs, helpers, feature map, fixtures and size lists become Medium; removing or weakening a journey stays Large
  - [ ] `npm run check:changed`; stale evidence stops a run in its first minute (FQA.2); the offline step gets its own command (FQA.5); a queue between worktrees
  - Accept: FLOOR gate, database, calculator, parser and provider files stay Large (unit); EARLY stale evidence stops the run in its first minute (unit); QUEUE a second run waits, says so, and a dead owner does not block it (unit); TIME run start to grade is 15 minutes or less in at least 9 of the next 10 graded PRs (eval)
  - Files: `qa/blast-policy.json`, `qa/src/verify.ts`, `qa/src/blast/run-steps.ts`, `qa/src/offline.ts`

- [ ] **T183 A PR is a draft until it is graded** · needs T180
  - [ ] Workflow skips drafts and starts on "ready for review"
  - [ ] One command commits the grade and prints the next step; it never merges
  - [ ] A PR without a task passes the grade job only when its level or paths need none; a task already on main is not asked for again (FQA.3)
  - Accept: DRAFT a draft starts no job and "ready" starts one run (human); MISSING a ready PR with a Medium or Large code change and no grade still fails (unit); DOCS a documents-only PR passes with the reason shown (unit); OLD a commit title naming a task already on main asks for no new grade (unit)
  - Files: `.github/workflows/verify.yml`, `qa/src/{hosted-grade,merge,grade-cli}.ts`, `docs/qa/independent-grade.md`

- [ ] **Checkpoint 2:** measured time against 20 minutes; ten PR runs without a false red; then the parent may make the checks required

## Part B: error messages

- [ ] **T184 Every failure says what happened and what to do**
  - [ ] Read the DeepSeek, Qwen and Doubao error pages; list each code with its reason in the spec
  - [ ] Provider errors carry a reason and provider name; raw text goes to 调用记录 only
  - [ ] One shared text function for child and parent, used by 检查, 读题, 练一练, 讲解, voice, video, 学习情况, 知识库 and 设置
  - Accept: from [SPEC-error-messages](../docs/SPEC-error-messages.md): REASON every failure gets its reason (unit); BODY no route returns provider text (unit); TEXT every reason has a child and a parent text (unit); DOWN our own server being away has its own text (unit); CHECK C12 stops pages from showing raw messages (unit); PAGE a scripted 402 shows the right text on the iPad and a phone (ui); H1 the parent approved the texts (human)
  - Files: `backend/src/brain/{call,provider-reason}.ts`, `backend/src/routes/{brain-errors,keep-alive}.ts`, `web/src/error-text.ts`, the callers

- [ ] **T185 A banner for problems only a parent can fix** · needs T184
  - Accept: SHOW an empty balance or refused key shows a banner on every parent page with the provider and the way to fix it (ui); CLEAR it goes after the next successful call to that provider (unit); QUIET busy, slow and network failures show no banner, and the child pages never show it (unit)
  - Files: `backend/src/usage/`, `backend/src/routes/settings.ts`, `web/src/App.tsx`, one new component

## Part C: worksheets

- [ ] **T186 Saved worksheets and the 练习单 page** · needs D4
  - [x] Parent approves the mockup (2026-12-31)
  - [ ] New tables (next free number), save inside `/api/practice`, list, detail and delete routes
  - [ ] Page with totals, filters, cards, selection and 再出一份; the note in 练一练; new journey and feature-map entry
  - Accept: SAVE a worksheet from points or wrong questions is stored with its selection, settings and items, also when the browser has gone; quick practice is not (unit); COPY editing or deleting a point or question later does not change an old worksheet (unit); COUNT card counts match the selection and totals count each point or question once under every filter, checked against random data (unit); PAGE list, filters, selection, delete and empty state work at 1280 and 390 px (ui); AGAIN 再出一份 opens the settings with the same selection and names anything that no longer exists (ui); OLD a database from before this version opens, and the previous version still starts on the new one (unit)
  - Files: `backend/src/store/migrations.ts`, `backend/src/worksheets/store.ts`, `backend/src/routes/{practice,worksheets}.ts`, `web/src/pages/Worksheets.tsx`, `web/src/worksheets/`, `web/src/nav.ts`

- [ ] **T187 The PDF of each worksheet** · needs T186 and D3
  - [ ] Trial first: headless Chrome under the live service's limits with a Chinese worksheet of 50 questions; record memory, disk and time. Stop here if it does not fit
  - [ ] Make the PDF from the saved worksheet with the existing print page, one at a time; store, serve, delete
  - [ ] Add `worksheets/` to the off-server backup; installation steps in `docs/SOP-deploy.md`
  - Accept: FILE a saved worksheet gets a PDF whose text matches its questions and answer page, with Chinese readable (unit); FAIL a crash, a timeout or a full disk leaves the worksheet, shows 再试一次 and leaves no half file (unit); SAFE a PDF opens only by its worksheet and no path from the request reaches the disk (unit); BACKUP the backup contains the PDFs and a restore opens one (unit); OPEN 打开 PDF works on the iPad (human)
  - Files: `backend/src/worksheets/pdf.ts`, `backend/src/routes/worksheets.ts`, `deploy/src/offsite-pack.ts`, `deploy/install.sh`, `docs/SOP-deploy.md`

- [ ] **Checkpoint 3:** the parent makes one worksheet from points and one from wrong questions, finds both in 练习单 and opens the PDFs
