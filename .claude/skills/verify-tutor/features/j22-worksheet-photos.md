# J22 Reference photos in 生成练习单

When 生成练习单 is opened from chosen questions in 学习情况, it shows `参考图片（可选，最多 6 张）` with the questions' saved photos (unticked, shared pages shown once), `拍照`, and `从相册选` (multiple at once). Ticking or uploading photos switches the worksheet call to the grading (vision) model with `purpose: practice`, keeps pictures out of browser history, refuses invalid or deleted photos before any model call while preserving the panel's choices, and leaves requests without photos on the practice model unchanged.

## Sub-features

- `j22-shared-upload` Two chosen questions sharing one saved page show a single unticked picture; ticking it sends `{ file }` so the server routes the page to every chosen question group with that file, and uploading two more sends three photos to the grading model with `whole worksheet page` rules while keeping both data URLs and raw base64 out of navigation state.
- `j22-refused-keeps` When a ticked photo is no longer owned by any chosen active question before submission, `/api/practice` refuses with HTTP 400 and a Chinese message; tapping `返回修改` returns to the panel with difficulty, requirements, uploads, and still-present photo ticks preserved (removed photos and their ticks are pruned).
- `j22-without-photos` Submitting chosen questions with no ticked or uploaded photo omits `photos`, uses the practice model, sends no images, omits photo rules from the prompt, and `再来一组` also omits `photos`.
- `j22-shared-survives-and-draft` Deleting the first of two questions sharing a page still allows the page for the remaining question; picking a broken file alongside a good file keeps the good one and reports `有 1 张打不开，没有加入。`; ticks, uploads, and typed text stay across adding another question, switching tabs, and unrelated exercises from `练一练` until a worksheet made from this draft finishes or is cancelled; in-flight upload reads stay kept per draft with `正在读取图片…` and disable `生成练习单` after returning from another tab until every upload ends.
- `j22-deleted-prunes-draft` When a chosen question is deleted (locally or found missing after returning to 学习情况), it leaves the selection, its tick leaves the draft, a shared page stays only while another chosen question has it, and uploads and typed wishes stay. If all chosen questions are deleted, the panel stays open saying none remain while keeping difficulty, wishes, and uploads. Editing and saving a question after returning to 学习情况 closes the panel without flickering back or falsely saying the question was deleted, writes the saved row into the draft immediately, and refreshes rows from the server (page 1 or `GET /api/attempts/:id` with `photo`) on return so `生成练习单` always sends the current question, answer, skill, kind, subject, and photo ticks (mixed subjects show an alert and cannot send; questions edited to `做对了` never say `已被删除`; failed checks leave the draft untouched). A finished worksheet clears the draft only if it still matches what was sent (including every row field), and only the newest worksheet request may update the practice page (even across leaving and reopening the page, late failure, or a newer request refused before sending).

## How to get to it (user POV)

1. Open 家长 → 学习情况, add two questions using the same photo, select both, and tap `用选中的错题出练习`.
2. Confirm one unticked shared picture is shown, tick it, upload two photos from `从相册选`, verify the vision-model notice, and tap `生成练习单`.
3. Return to 学习情况, open the panel with custom difficulty and requirements, tick a photo whose question is then deleted, tap `生成练习单`, read the Chinese error, and tap `返回修改`.
4. Submit a chosen question with no photos ticked or uploaded and confirm the practice model is used with zero images.

## Driving it with Playwright

`QA_PORT=8798 npm run verify:e2e -- --grep J22` runs both the 1280 px and 390 px cases. Each starts a private fake-mode instance, clears existing records, and drives all three steps using synthetic fixtures (`sheet-1.png`, `sheet-2.png`, `sheet-3.png`).

- At 1280 px, check `1 shared-tick-upload-two-1280`, `2 refused-keeps-choices-1280`, `3 without-photos-1280`, `4 shared-upload-msg-and-draft-keep-1280`, `5 draft-kept-after-skill-and-prunes-deleted-1280`, `6 deleted-questions-keeps-draft-1280`, `7 edit-after-restore-keeps-draft-1280`, and `8 slow-worksheet-replaced-by-newer-1280`.
- At 390 px, check `1 shared-tick-upload-two-390`, `2 refused-keeps-choices-390`, `3 without-photos-390`, `4 shared-upload-msg-and-draft-keep-390`, `5 draft-kept-after-skill-and-prunes-deleted-390`, `6 deleted-questions-keeps-draft-390`, `7 edit-after-restore-keeps-draft-390`, and `8 slow-worksheet-replaced-by-newer-390`.

## Gotchas

`qa/e2e/fake-brain.ts` returns a synthetic worksheet reply when the prompt includes `[Knowledge worksheet]`, so J22 inspects `/api/usage/calls?purpose=practice` and `/api/trace/:id` to verify the model (`fake-qwen` vs `fake-deepseek`), image count, and prompt rules end to end.
