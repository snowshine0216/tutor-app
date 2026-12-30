# 喵老师 verification map

This directory is the maintained source for verifying what the child and the parent can do in the tutor web app.
Read this index before driving the app, then use the matching feature file as the recipe. Check C6 (T48) parses the
Features and Not driven yet sections below. Every nav tab (`web/src/nav.ts`) and every `/api` and `/ws` route in
`backend/src` must be named in one of them, and every path named there must exist. A path in Features is one a journey
drives. Name each route exactly. After editing the map, run `npm run feature-map` to refresh
[`qa/feature-map.yaml`](../../../../qa/feature-map.yaml). The test suite checks this export against the map,
the Playwright steps and the acceptance criteria that cite each journey.

## Baseline preconditions

- The fake-mode tutor is up at `http://127.0.0.1:8788`, started by this run (`scripts/launch.sh`) or by Playwright's
  `webServer` (`npm run verify:e2e`).
- `scripts/doctor.sh` exits 0: the instance is ours, the child is the synthetic `测试宝贝`, the dataDir is temp, and `web/dist` is fresh.
- Photos come only from `qa/fixtures/images/` (synthetic, listed in `MANIFEST.json`). Never use a real photo of her work.
- Never drive the real app (`npm run dev` on :5173 / `npm start` on :8787). It has real keys, spends money, and uses `backend/data`.

## Driving conventions

- Start every journey from a fresh instance unless its preconditions say otherwise. A reused instance keeps settings, standard answers and saved attempts
  (J7 and J8 clean up after themselves through the API, so they can repeat).
- Journeys normally share one server with `TUTOR_FOLLOWUP_ENABLED=1`. J19 starts its own instance with the switch unset. Take expected counts from the API, not from the seed.
- Nav tabs are `role="tab"` (`getByRole('tab', { name: '练一练' })`).
- Prefer roles and visible Chinese labels (`开始检查`, `都对，开始批改`, `讲给我听`) over CSS. Use CSS only for item state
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

- [J1 Check a math sheet](./j1-check.md) covers photo, readings, the confirm step for an unsure reading, marks with the calculator, and an aloud written fallback when preparation produces no usable talk plan. The fallback can use the same note picked during preparation. Confirmed homework retains its first written answer and calculator result after dashboard reload on desktop and phone. With `FIGURES_ENABLED` off (the default) a diagram sheet shows no crop preview and stages nothing (`J1 figures-off`). Streamed read-aloud plays before a held `/api/speak` response finishes and returns to idle after it ends (`J1 stream-read`). The readings step checks that the grade reports figures off by default. Routes: `/read`, `/check`, `/parent/dashboard`, `/api/grade`, `/api/attempts`, `/api/speak`.
- [J2 Correct a reading](./j2-correct.md) covers editing a reading before marking, the calculator re-check, preparing only the remaining mistake, and the saved attempts. Routes: `/check`, `/api/grade`, `/api/attempts`.
- [J3 Practice from mistakes and print](./j3-practice.md) covers a set from the last sheet, varied question forms, levels 1–6, immediate 1st-try miss save into 错题库 (`/api/attempts`, never 知识库) without try-2 duplicates, a first-try hint, the score, and a 2-page A4 print. Routes: `/practice`, `/check`, `/api/practice`, `/api/attempts`.
- [J4 Talk: check homework by voice](./j4-talk-homework.md) covers the injected mic, the scripted voice, check_homework (photo), marks on screen and in captions, the spoken confirmation, a second photo starting a clean conversation (the first sheet saved then), and saving at the end. The reading eval separately checks the full story and spoken hints. The graded sheet appears without another settings request. A slow full page shows progress even during a voice notice, gives a timing hint, and passes omitted labels to the tutor with a partial grade. A notes-only page shows the key points, teaches them one at a time (English first for English notes), and saves no attempts. Routes: `/talk`, `/ws/voice`, `/api/grade`, `/api/attempts`.
- [J5 Talk help questions](./j5-talk-help.md) covers show_writing (stroke order) and a help question that is not an answer (nothing saved). Routes: `/talk`, `/ws/voice`.
- [J6 语文 check](./j6-chinese.md) covers 语文 marks, 怎么拼, 怎么写 (stroke order) and the 语文 explanation. Routes: `/check`, `/api/grade`, `/api/speak`.
- [J7 Parent switches the grading model](./j7-model-switch.md) covers saving the 批改作业 model, the next grade using it (ledger cross-check), 调用记录 showing it, and saving the learner profile (`年级`, `年龄`, `教材`, `老师要知道的事`) under 孩子和老师 at 1280 and 390 px. It checks grade changes during age saves, refused age keeping its error on grade change, inline save errors with matching red borders on select and input, out-of-order saves across settings, preservation of newer text and save results, and confirmation alongside an unrelated error. Routes: `/check`, `/parent/settings`, `/api/settings`, `/api/grade`, `/api/usage/calls`, `/parent/trace`.
- [J8 识别测试](./j8-lab.md) covers comparing two models on a photo, saving a standard answer, re-running it, and accuracy. Routes: `/parent/lab`, `/api/brain/models`, `/api/lab/run`, `/api/lab/fixtures` (GET, POST), `/api/lab/stats`.
- [J9 Parent lists](./j9-parent-lists.md) covers adding, opening, replacing and deleting named HTML tabs in 设置, plus 费用, 调用记录 and 学习情况: filters and paging in the URL, empty states, Phoenix export status (`已全部发送`, `N 条待发送`, `Phoenix 待清除`, `Phoenix 已清除`), 异地备份 status in 设置 (`未设置`, Singapore dates, 48 h / 8 day warnings, `读不到备份状态`), 14/90/35-day backup retention and server setup wording, and 1280 / 390 px. Routes: `/parent/lab`, `/parent/costs`, `/parent/trace`, `/parent/dashboard`, `/parent/settings`, `/api/usage/summary`, `/api/usage/calls`, `/api/usage/facets`, `/api/summary`, `/api/attempts`, `/api/trace/status`, `/api/offsite/status`, `/html`, `/api/html-tabs`, `/api/html-tabs/:id`.
- [J10 识别测试 word problems](./j10-lab-two-step.md) covers a row, a standard answer and a mark for each step (算式 / 答) of a word problem. Routes: `/parent/lab`, `/api/lab/run`, `/api/lab/fixtures` (GET, POST).
- [J11 Photo reading and 知识库](./j11-reading.md) teaches knowledge boxes, then reads each full question and its options in paper order. With follow-up on, the 1280 and 390 px journeys type and speak an answer, “这个答案对吗”, and 下一题. They check the neutral acknowledgment, deferral until the page is done, one move to the next question and unchanged attempts. Automatic mode can start listening after playback and advance on 好. The journey also covers word and method help, saving vocabulary and review questions, listening after crop upload, audio ownership, photo replacement, loading and retry, slow sheets and notes-only pages. Routes: `/read`, `/api/read`, `/api/read/ask`, `/api/read/review`, `/ws/voice`, `/api/settings`, `/parent/dashboard`, `/parent/knowledge`, `/parent/trace`, `/api/knowledge`, `/api/video/status`, `/practice`, `/api/practice`.
- [J12 Selected mistakes](./j12-selected.md) filters 移多补少 by the requested quantity, updates accuracy after topic linking, saves/applies/deletes reusable custom worksheet prompts and customizes printable practice from up to 50 mistakes on desktop and mobile. Routes: `/parent/dashboard`, `/api/attempts`, `/api/summary`, `/api/prompts`, `/api/prompts/:id`, `/practice`, `/api/practice`.
- [J13 Worksheet grading](./j13-grading.md) accepts four correct expressions, shows the right column in printed order and confirms two crossing lines before scoring. Routes: `/check`, `/api/grade`, `/api/attempts`.
- [J14 Answer management](./j14-management.md) sets and clears manual review in 错误类型, edits answers, cancels and confirms a single deletion and removes a selected page on mobile, shows each checked row's worksheet photo with zoom, retry, add/replace/remove in 编辑 (carried over across re-checks under P4) and clean-up on delete, and, only when `FIGURES_ENABLED` is on (T108, off by default), keeps each same-stem and each same-numbered question's own original figure (crop preview, 调整配图, 配图缺失 reattachment, including a figure file removed from disk, zoom, restart, delete) in 答题记录. With the flag off none of those crop buttons, routes or rows exist. Routes: `/parent/dashboard`, `/check`, `/api/grade`, `/api/attempts`, `/api/summary`, `/api/attempts/:id`, `/api/attempts/delete`, `/api/photos/:name`, `/api/attempts/:id/photo`, `/api/figures`, `/api/attempts/:id/figure`.
- [J15 Help questions](./j15-help-records.md) keeps unanswered photos and typed help out of assessment history. A practice miss is saved before exit and a later correction keeps the first answer without another write on desktop and phone. Routes: `/parent/dashboard`, `/check`, `/practice`, `/api/grade`, `/api/attempts`, `/api/summary`, `/api/practice`.
- [J17 Video demos](./j17-video.md) keeps video off by default, turns 视频小演示 on in 设置, and offers the priced clip under a 检查作业 explanation and a 练一练 hint, posting only on a tap. Routes: `/parent/settings`, `/api/settings`, `/check`, `/practice`, `/api/video/status`, `/api/video`.
- [J16 Knowledge worksheets](./j16-notebook.md) backfills long notes, corrects historical associations and generates a multi-topic worksheet. Checks safe Key Points in preview and PDF after multi-selection. Routes: `/parent/knowledge`, `/parent/dashboard`, `/api/knowledge`, `/api/knowledge/link`, `/api/attempts`, `/practice`, `/api/practice`.
- [J18 Talk: a silent chat says so and comes back](./j18-talk-stall.md) covers the 8 s watchdog after her line, the 喵老师没听到 notice, the reconnect about the same photo, and saving the sheet once across the reconnect. Routes: `/talk`, `/ws/voice`, `/api/grade`, `/api/attempts`.

- [J19 Finish the worksheet first](./j19-finish-first.md) runs with follow-up off, opens the chat address directly and redirects to 检查作业, reads a photo through the last question, plays the original and explanation, keeps the review, vocabulary and video controls, and makes no follow-up or voice-chat request at 1280 and 390 px. On a stale reading page, 语音追问 replaces a typed network error with the finish-first message. Routes: `/parent/dashboard`, `/talk`, `/check`, `/read`, `/api/read`, `/api/speak`, `/parent/settings`, `/api/settings`, `/api/read/ask`, `/ws/voice`.
- [J24 Today](./j24-today.md) opens 今天, saves task records and retries failed saves, and lets parents add, edit and delete one-off and repeating tasks while preserving earlier records. Routes: `/today`, `/check`, `/api/tasks`, `/api/tasks/:id/days/:day`, `/api/tasks/:id`, `/api/tasks/:id/delete`.
- [J25 Worksheet photos](./j25-worksheet-photos.md) adds finished worksheet photos to a task day, zooms thumbnails, confirms removal with distinct accessible names and card focus, retries a refused upload, opens 检查作业 with 检查这张 without calling `/api/grade` until 开始检查 is tapped, abandons a slow 检查这张 load on any other action (leaving, day/view change, card toggle, typing, or opening a parent form), blocks a parent edit on a failing upload, and shows held photos, refused uploads and refused removals in notices when the card is covered or on another day or view. Routes: `/today`, `/check`, `/parent/dashboard`, `/api/tasks/:id/days/:day/photos`, `/api/tasks/:id/days/:day/photos/:name`, `/api/photos/:name`, `/api/grade`.
- [J26 Diary and voice dictation](./j26-diary.md) saves daily diary entries, shows failed saves across days, merges two devices without losing text, and records speech into an editable box with correction marks for both the diary and task notes. Routes: `/today`, `/api/diary`, `/api/diary/:day`, `/api/dictation`.
- [J27 Calendar views and first page](./j27-calendar.md) opens the root path on 今天, zooms between 日, 周 and 月 (including ＋ back to 日 with keyboard focus restored) with accurate totals up to today, retries failed weeks without counting zeros, keeps an open parent form, failed photo notice and unsaved diary text across view changes, and reloads month totals after adding a repeating task. Routes: `/today`, `/check`, `/api/tasks`, `/api/diary`, `/api/tasks/:id/days/:day/photos`.

- [J20 Explain taps](./j20-explain-taps.md) counts opening 帮我读懂 once per photo reading at 1280 and 390 px, keeps the accuracy, opens practice and confirms deletion from 听过讲解的题, and keeps that list's page after a reload apart from 答题记录. Routes: `/read`, `/api/read`, `/api/read/explained`, `/api/speak`, `/parent/dashboard`, `/api/summary`, `/api/explained`, `/api/explained/:id`, `/practice`, `/api/practice`.
- [J21 Add a question by hand](./j21-add-question.md) adds a 错题 with topics and a photo from an empty 学习情况 at 1280 and 390 px, verifies 只是收藏 leaves all four figures unchanged and uses its own chips, refuses bad maths marks, confirms dirty close in the page, keeps unsaved drafts across tab switches and failed loads, recovers after a lost answer via `GET /api/attempts/:id`, restores keyboard focus, and retries only the photo after an upload failure. Routes: `/parent/dashboard`, `/parent/knowledge`, `/api/attempts/added`, `/api/attempts`, `/api/attempts/:id`, `/api/attempts/:id/photo`, `/api/summary`, `/api/knowledge`.
- [J22 Reference photos in 生成练习单](./j22-worksheet-photos.md) shows shared saved photos unticked alongside `拍照` and multi-file `从相册选` for chosen questions at 1280 and 390 px, sends ticked `{ file }` pages and uploads to the vision model without putting base64 in history, keeps a shared page allowed while any chosen question holds it, reports broken uploads, keeps drafts across adding questions and tab switches, preserves choices after a refused photo, and keeps photo-free worksheets on the practice model. Routes: `/parent/dashboard`, `/parent/knowledge`, `/practice`, `/api/practice`, `/api/settings`, `/api/usage/calls`, `/api/trace/:id`.
- [J23 Question list in 拍照读题](./j23-question-list.md) lists every readable and `没读清楚` question in paper order under any 知识点 at 1280 and 390 px, trims shared stems across neighbouring parts, tracks `看过` per lesson across tab switches, keeps `读题追问` mounted across `回到题目列表`, supports `再拍这一题` with one-level `回到整页题目` restore, opens matching `想看哪一题` directly without auto-reading, and omits the list for one readable question. Routes: `/read`, `/practice`, `/api/read`, `/api/speak`.

- [J28 Teaching talk on 检查作业](./j28-check-talk.md) covers preparation, reading aloud, typing and tapping in maths, maths written in English, and English, hidden answers, and restarting after reload at 1280 and 390 px. The microphone opens on the tap, interrupts a maths line, and closes after the spoken recap. Her spoken words show in the chat. Routes: `/check`, `/api/grade`, `/api/check/confirm`, `/api/check/talk/start`, `/api/check/talk/event`, `/api/speak`, `/ws/check-talk`.
- [J30 帮我读懂](./j30-read-understand.md) opens maths printed in English with the printed English, starts 帮我读懂 from a tap, finishes a maths talk by voice and an English talk by typing and tapping, and keeps the whole meaning off the page until the end. Her spoken words show in the chat, and reading buttons do not spin while the tutor speaks. Follow-up stays off. Routes: `/read`, `/api/read`, `/api/read/explained`, `/api/read/understand/start`, `/api/read/understand/event`, `/api/speak`, `/ws/read-understand`.

## Not driven yet

These routes lack a browser journey. Each entry explains which behavior still needs checking.

- `/api/video/:taskId`: polling a clip (every 15 s) and a finished clip; the scripted transport stays PENDING. Route tests cover polling.
- `/api/health`: polled by Playwright's `webServer` and `scripts/doctor.sh` before every run; no journey checks its body.
- `/api/explain`: compatibility for written-explanation callers. The check page now gets its written fallback through the talk route.
- `/api/regrade`: correcting a 语文 or English reading (J2 corrects a math reading, which the calculator re-checks in the page).
- `/api/lab/fixtures/:id`: deleting a standard answer in 识别测试.
- `/api/cache`: 设置 loads the grading cache stats (J7 opens 设置) but nothing checks them, and 清除 (DELETE) is not clicked.
- `/api/settings/ping`: 设置 测试连接 (the fake providers have no scripted ping).
- `/api/usage/recent`: no page calls it (recent calls, for the parent at the terminal).
- `/api/speak/cache`: no page calls it (read-aloud cache stats and clear, for the parent at the terminal).
- `/api/trace`: the list (GET) is not used by a page; `DELETE /api/trace` is clicked in J9's Phoenix sync test.
- `/api/trace/:id`, `/api/trace/image/:name`, `/api/trace/:id/replay`: 调用记录 detail, its photo, and 重放.