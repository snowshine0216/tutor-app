# 喵老师 verification map

This directory is the maintained source for verifying what the child and the parent can do in the tutor web app.
Read this index before driving the app, then use the matching feature file as the recipe. Check C6 (T48) parses the
Features list below. Every nav tab and every `/api` and `/ws` route must appear in it.

## Baseline preconditions

- The fake-mode tutor is up at `http://127.0.0.1:8788`, started by this run (`scripts/launch.sh`) or by Playwright's
  `webServer` (`npm run verify:e2e`).
- `scripts/doctor.sh` exits 0: the instance is ours, the child is the synthetic `测试宝贝`, the dataDir is temp, and `web/dist` is fresh.
- Photos come only from `qa/fixtures/images/` (synthetic, listed in `MANIFEST.json`). Never use a real photo of her work.
- Never drive the real app (`npm run dev` on :5173 / `npm start` on :8787). It has real keys, spends money, and uses `backend/data`.

## Driving conventions

- Start every journey from a fresh instance unless its preconditions say otherwise. A reused instance caches graded photos and keeps settings.
- All journeys of one `verify:e2e` run share one server. Take expected counts from the API, not from the seed.
- Nav tabs are `role="tab"` (`getByRole('tab', { name: '练一练' })`).
- Prefer roles and visible Chinese labels (`开始检查`, `都对，开始批改`, `听讲解`) over CSS. Use CSS only for item state
  classes (`.it.unsure|ok|bad|blank`).
- One `step()` per user action, so each action gets its screenshot.
- Child pages run at iPad 820×1180, parent pages at Mac 1440×900 (`test.use(MAC)` from `steps.ts`).

## Proof and skip reporting

- Capture the action and the resulting state: screenshot per step, a video and a trace per journey, plus console errors = 0.
- Mutation proof: a second view of the stored value, for example 学习情况 after saving attempts.
- Record the journey id in the test title (`J1 …`), so reports and evidence files can be traced back to it.
- If a precondition is missing from the seed, the journey fails and the reason goes in that feature's Gotchas. Never
  weaken a journey to make it pass.
- An entry point that was not driven is not verified, even if another path reaches the same screen.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behaviour, then exactly four
H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with Playwright`, `Gotchas`.

## Features

- [J1 Check a math sheet](./j1-check.md) covers photo, readings, the confirm step for an unsure reading, marks with the calculator, and 听讲解. Routes: `/check`, `/api/grade`, `/api/explain`, `/api/attempts`, `/api/speak`.
- [J2 Correct a reading](./j2-correct.md) covers editing a reading before marking, the calculator re-check, dropping the old explanation, and the saved attempts. Routes: `/check`, `/api/grade`, `/api/explain`, `/api/attempts` (`/api/regrade`, for a non-math correction, is not driven yet).
- [J3 Practice from mistakes and print](./j3-practice.md) covers a set from the last sheet, levels 1–6, hint then answer, the score, and a 2-page A4 print. Routes: `/practice`, `/api/practice`, `/api/attempts`.
- [J4 Talk: check homework by voice](./j4-talk-homework.md) covers the injected mic, the scripted voice, check_homework (photo), marks on screen and in captions, the spoken confirmation, and saving at the end. Routes: `/talk`, `/ws/voice`, `/api/grade`, `/api/attempts`.
- [J5 Talk help questions](./j5-talk-help.md) covers show_writing (stroke order) and a help question that is not an answer (nothing saved). Routes: `/talk`, `/ws/voice`.
- [J6 语文 check](./j6-chinese.md) covers 语文 marks, 怎么拼, 怎么写 (stroke order) and the 语文 explanation. Routes: `/check`, `/api/grade`, `/api/explain`, `/api/speak`.
- [J7 Parent switches the grading model](./j7-model-switch.md) covers saving the 批改作业 model, the next grade using it (ledger cross-check), and 调用记录 showing it. Routes: `/parent/settings`, `/api/settings`, `/api/grade`, `/api/usage/calls`, `/parent/trace`.
- [J8 识别测试](./j8-lab.md) covers comparing two models on a photo, saving a standard answer, re-running it, and accuracy. Routes: `/parent/lab`, `/api/models`, `/api/lab/run`, `/api/lab/fixtures` (GET, POST), `/api/lab/stats` (DELETE of a standard answer is not driven yet).
- [J9 Parent lists](./j9-parent-lists.md) covers 费用, 调用记录 and 学习情况: filters and paging in the URL, empty states, and 390 px. Routes: `/parent/costs`, `/parent/trace`, `/parent/dashboard`, `/api/usage/*`, `/api/summary`, `/api/attempts`.
