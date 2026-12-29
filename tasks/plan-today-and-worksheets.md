# Plan: 今天 tab, own questions, snapshots and question list (T157 to T171)

Status: accepted by the parent on 2026-12-28. Spec: [SPEC-today-and-worksheets](../docs/SPEC-today-and-worksheets.md). Tasks: [todo-today-and-worksheets](todo-today-and-worksheets.md).
Features first, each with acceptance tests. Deeper verification follows in its own PRs.

## 1. Order

| PR | Task | Starts when | Why |
|---|---|---|---|
| 1 | T157 Add a question | T146 is merged | Both change 学习情况, 答题记录 and the database |
| 2 | T158 Snapshots in worksheets | T157 is merged | Uses the photos and the 只是收藏 kind from T157 |
| 3 | T159 Question list | T146, T150 and T151 are merged | All change the same reading page |
| 4 | T160 Voice to text (server) | the plan and its budget are accepted | New files only; biggest unknown, so early |
| 5 | T161 Tasks: data and rules | the prototype is approved | New tables and routes, no page yet |
| 6 | T162 今天 page: tasks | T161 | The tab appears; the app still opens on 检查作业 |
| 7 | T163 Finished worksheet photos | T162 | |
| 8 | T164 Diary with voice | T160, T162 | Adds the microphone and the editable box, here and in the task note |
| 9 | T165 周, 月 and first page | T164 | The app opens on 今天 only when the page is complete |

PRs 1 to 3 and 4 to 9 are separate lines and can run at the same time in separate worktrees. If T146, T150 or T151 is slow, the 今天 line goes first.

## 2. Things that could break existing behaviour

| Risk | Answer |
|---|---|
| T146 and T147 already use database steps 16 and 17 | Steps are numbered by position. Whoever merges second moves its step to the end before merging. Never merge two branches with the same number |
| Deleting a question deletes a photo a task uses | T161 changes clean-up and photo access in the same PR as the first task photo table, with a test in both directions |
| A new kind of record slips into the statistics or hides homework | T157 tests accuracy, weakest topic, 14-day count, voice summary and 答题记录 before and after |
| Worksheets change for people who tick no photo | T158 compares the model request with one recorded before the change |
| The reading prompt change makes ordinary pages worse | T159 is two commits: the list first, then the limit. The second waits for the replay and the live check and can be left out |
| Journeys that open `/` expect 检查作业 | Only T165 changes the first page, and all journeys run on it |

## 3. Tests with each feature PR

For each: a failing test first, unit tests for the rules, one browser journey at iPad and phone size, the feature file, and the feature map.
Three checks are not left for later because a mistake here loses data: repeating-day rules (property test), "earlier records never change" (property test), and photo clean-up in both directions.

Journeys: J21 add a question, J22 snapshots, J23 question list, J24 今天 tasks, J25 worksheet photos, J26 diary, J27 calendar. T145 to T155 use J19 and J20, so numbers are taken when a branch starts.

## 4. Verification PRs, after the features

| PR | Task | Adds |
|---|---|---|
| 10 | T166 Regression | Journeys across features: same photo in a question and a task; edit a series after records exist; two devices; midnight; offline save; long texts |
| 11 | T167 Property and fuzz tests | Random rules, dates and edits against a simple day-by-day model; random bodies to every new route; random corrections against rule V4 |
| 12 | T168 Model-based tests | Task: add, do, undo, split, delete, reload. Voice: record, wait, edit, fail, retry, leave the page. Random paths, compared with a small model |
| 13 | T169 Mutation tests | Repeating days, series split, correction check, statistics exclusion, photo clean-up. Added to the nightly set, so other PRs do not get slower |
| 14 | T170 Evals | Correction: 40 written sentences with known mistakes, including ones that must not change. Snapshots: does the worksheet fit the photo? Free replay in `verify`, live runs only with a budget |
| 15 | T171 Clean-up | Gaps found by T166 to T170 and the feature map's "not driven" list |

A bug found here is fixed in its own small PR with a guard, not inside the test PR.

## 5. Which checks run when

1. **While coding:** only the test files next to the change, then `npm run typecheck`.
2. **Before each commit:** `npm run check:fast`, and the one journey of the page.
3. **Before the PR:** `npm run blast` once to see the level, then `npm run verify` once on the committed tree. It already leaves out what the change cannot reach (T153).
4. **After a review fix:** the failing test and its neighbours, then one last `npm run verify`. No full run per review comment.
5. **Never by hand:** the whole mutation set. The nightly run on `main` covers it.

Every feature PR here is at least Medium. T157, T160 and T161 are Large because they touch the database, a provider or photos, so those get the full run and an independent reviewer. The others mostly save the mutation time.

## 6. Money and authority

- Gemini Helium (High, through agy) implements. The coordinating agent writes the briefs and reviews. When agy reaches its limit, the work stops and waits for the reset (the parent, 2026-12-28).
- A Large PR still gets a fresh independent grade, because the coordinating agent writes the briefs.
- T160: at most ¥1 for a speech test with recordings the parent agrees to. T159: at most ¥1 for a page of more than 15 questions. T170: a budget is asked for then. Nothing is spent before a yes.
- The merge permission in the finish-first plan names T145 to T153 and T156. It does not cover these tasks: the parent merges, and a merge goes live.
- Most of these PRs are over 400 lines, so `merge:safe` will refuse them for size as well.
