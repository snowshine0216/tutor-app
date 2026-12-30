# 今天 tab, own questions, snapshots and question list

Spec: [SPEC-today-and-worksheets](../docs/SPEC-today-and-worksheets.md). Plan: [plan-today-and-worksheets](plan-today-and-worksheets.md).
Acceptance lines are in section G of the spec. Each task adds its entry to `tasks/acceptance.yaml` when it starts.

## Before any code

- [x] The parent approves the spec and plan (2026-12-28)
- [x] The parent approves the 今天 prototype (2026-12-28)
- [x] The parent agrees to at most ¥1 for T160 and at most ¥1 for T159 (2026-12-28)
- [x] The parent gives a few short recordings for the T160 speech test (2026-12-28)

## Features

- [ ] **T157 Add a question**: record kind and statistics, route, form with topics and photo, journey, feature map
  - Accept: ADD The three kinds are saved together with their topics or not at all, and a repeated save adds nothing twice (unit); STATS 只是收藏 changes no figure anywhere (unit); CALC A maths answer or mark that disagrees with the calculator is refused (unit); KEEP An added question never hides a homework row and is never hidden by one (unit); PAGE Add, photo, topics and filter work at 1280 and 390 px (ui); REPLAY The free practice replay stays clean after the change to the practice instructions (eval); H1 The parent accepts it (human)
- [ ] **T158 Snapshots**: photo choice and upload in the panel, route and photo access, prompt and model choice, journey, feature map
  - Accept: NONE Without photos the request to the model is unchanged, byte for byte (unit); SEND Ticked photos reach only the group of their own questions, uploaded ones reach every group (unit); LIMIT More than 6 photos, a photo of a question that was not selected and a deleted photo are refused before any call (unit); PAGE Choosing and uploading work (ui); REPLAY The free practice replay stays clean after the change to the practice instructions (eval); LIVE The worksheet fits the photo (human; after the release, decided by the parent on 2026-12-30)
- [ ] T158 after the release, by the parent (paid): make one real worksheet from a photo in 生成练习单 and see that it fits the photo. Look at the photo rule too (F158.12). A misfit is a new follow-up.
- [ ] **T159 Question list**: list and return, unreadable questions, then the limit of 30 with replay and live check, journey, feature map
  - Accept: ALL every question on the page is listed, unreadable ones too (unit); MANY a page of more than 15 is read whole (eval); PICK a tap explains that question and returns to the list (ui); H1 the parent accepts it (human)
- [x] **T160 Voice to text on the server**: speech test, provider and price, correction and its check, privacy
  - Accept: FAIL Each failure still gives her the heard text, or a named failure so she can type (unit); FIX A correction that changes a digit or a number word, adds or drops a sentence or rewrites too much is refused and the heard text is used (unit); SECRET No text or recording is in the call records, the server log or Phoenix (unit); HEAR Price, address and quality are measured on agreed sample recordings (eval); H1 The parent accepts it (human)
- [x] **T161 Tasks of the 今天 tab: data and rules**
  - Accept: REPEAT Every repeat rule gives exactly the right days, across months, years and leap days (unit); SPLIT Changing or deleting one day, or that day and later, never touches the record of an earlier day, and a recorded day stays visible unless it is deleted (unit); RECORD Done, minutes, difficulty and note are saved separately, can be undone and survive a restart and a rollback to the older version (unit); ROUTE Each route refuses bad input, an unknown task and a day the task is not on, and then changes nothing (unit); PHOTO Deleting a question never removes a photo a task uses, and the reverse, and only a photo in use is served (unit); H1 The parent accepts it (human)
  - A day record PUT also accepts an existing unskipped row, even if the day no longer appears. Reading, PATCH and delete still follow the visibility rule.
- [ ] **T162 今天 page: tab, day view, done and details, 家长 add and edit, journey, feature map**
  - Accept: DO Done, time, difficulty and note survive a reload (ui); EDIT The parent adds, changes and deletes one-off and repeating tasks, and records of earlier days stay as they were (ui); SAVE While the page stays open, a slow, failed or late answer never loses or reverts what was entered, and the page says when something is not saved (unit; a reload after a failed save may lose the text, accepted by the parent on 2026-12-29); H1 The parent accepts it (human)
- [ ] **T163 Finished worksheet photos and 检查这张, journey, feature map**
  - Accept: STORE A photo is kept with the task of that day after a reload and nothing is spent (ui); CHECK 检查这张 opens 检查作业 with that photo and checks nothing before her tap (ui); SAFE A failed, late or refused upload or removal is shown and never changes other entries, and no photo appears on another task or day (unit); H1 The parent accepts it (human)
- [ ] **T164 Diary: saving, two devices, microphone and editable box (also for the task note), journey, feature map**
  - Accept: DIARY Typed text survives a reload, and two devices never lose text (unit); VOICE Speak, edit, 放进日记 and 放进备注 (ui); ASK Nothing is recorded or sent before a tap, recording stops by itself after 2 minutes, a double tap sends once, and every failure leaves typing possible (unit); PRIVATE Diary text and recordings appear in no log, call record or trace (unit); H1 The parent accepts it (human)
- [ ] **T165 周 and 月, totals, first page, all journeys, feature map**
  - Accept: ZOOM 日, 周 and 月 show the same tasks, diary days and totals as the stored records, up to today (unit); OPEN The app opens on 今天, and every other way into the app still works (ui); NOW What was just entered counts at once, a week that could not be loaded is never counted as zero, and changing the view never loses unsaved text (unit); H1 The parent accepts it (human)

## Verification

- [ ] T166 Regression journeys
- [ ] T167 Property and fuzz tests
- [ ] T168 Model-based tests
- [ ] T169 Mutation tests, nightly
- [ ] T170 Evals
- [ ] T171 Gaps and clean-up
- [x] **T172 Refreshed worksheet rows keep the sheet visible**: step 21 adds `attempt_checks` to record a row's original check time before `persistDecision` moves `ts` (on `refresh` and `touchDate`); `lastCheckOf` uses `checkTs` (else `ts` when `failCount === 1`, else unknown), `latestHomework` keeps rows at or after the latest check time, and `photos/carry.ts` / `photos/link.ts` group siblings by `COALESCE(attempt_checks.ts, attempts.ts)` within the row's own check only.
  - Accept: SHEET A question read again hides no other question of its sheet, remembering its original check in `attempt_checks` (unit); RECHECK Checking a sheet again still counts it once even when all rows of the newer check are refreshed (unit); SAME For data without a refresh every figure, list and carried photo choice is as before (unit); WIDE Full-width digits in a sum are checked by the calculator like ordinary ones (unit); H1 The parent agreed on 2026-12-30 to repair this in its own change (human)
