# Parent learning verification map

The [approved plan](../../tasks/plan-parent-learning.md) and [checklist](../../tasks/todo-parent-learning.md) cover the parent workflows. Run `npm run verify` from a clean commit. The result in `qa/runs/latest` points at a folder containing report.md, report.json, tests.json and e2e/. Browser proof uses real routes and SQLite with synthetic data, scripted generation, and fake voice.

| Acceptance | Automated evidence |
|---|---|
| Preserve older content and dates, extend limits, paginate and filter 45 records | backend/src/routes/notebook.test.ts and J16 steps 1, 3 |
| Rename without duplication and preserve study date, navigate links, disassociate and restore | J16 step 2, backend/src/routes/notebook.test.ts |
| Keep help out of assessment history, preserve submitted answers | J5, J11, J15, shared/src/problems.test.ts, web/src/practice/view.test.ts and backend/src/voice/tools/runner.test.ts |
| Edit and remove selected records without old duplicates resurfacing | J14 and backend/src/routes/attempt-management.test.ts |
| Keep selected mistake practice | J12 |
| Enforce topic coverage, count, difficulty, optional content, duplicate retries and 50-question batching | backend/src/brain/worksheet.test.ts, backend/src/routes/custom-practice.test.ts, J16 steps 4–5 |
| Save generated attempts by knowledge ID and print A4 | J16 step 5 and three-topics.pdf, J3 for the existing six-question sheet |

The focused regression logs, before-and-after mutation reports, local screenshots, and temporary server checks are under `qa/runs/parent-learning/`. The standard Stryker reports are under `qa/runs/mutation/`. The repository ignores these run outputs. The browser journey sources, this index and feature guides are tracked. The checks do not evaluate live model quality or deploy to the family server.
