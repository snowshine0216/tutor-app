# J25 Worksheet photos

The child can attach photos of a finished worksheet to a task on a given day, zoom any thumbnail, remove a photo after confirming (keeping keyboard focus inside the card and distinct accessible names per photo), retry a failed upload, and send a saved photo straight to 检查作业 without grading it before she taps 开始检查. A slow 检查这张 load is abandoned as soon as she does anything else (opens/closes a card, opens a parent form, types, changes the day or view even when coming back, leaves the page, or taps another photo), and nothing is applied in 检查作业 either. A failing upload blocks a waiting parent edit, and every held photo, refused upload or refused removal is shown in the notices whenever its card is covered by a parent form or another day/view is shown.

## Sub-features

- `j25-add-zoom-remove` adds two synthetic worksheet photos before marking the task done, zooms one in a modal dialog closed with Escape, confirms both survive a reload and stay absent on another day of the same repeating task, cancels one removal and confirms another with keyboard focus kept inside the card and the exact remaining photo checked.
- `j25-retry-upload` returns one HTTP 500 on upload, keeps 照片没保存。 and the chosen photo for 再试一次 and 不要了 while 拍照 and 从相册选 stay disabled, confirms no `/api/grade` request runs, and confirms the photo survives a reload after retry.
- `j25-check-this` taps 检查这张，第 1 张 to open 检查作业 with that photo loaded, makes no `/api/grade` request from start to finish before she taps 开始检查, and then grades the sheet normally. The marked result survives a reload; sending the photo again from 今天 clears it, also after another reload.
- `j25-slow-check-leave` delays the photo load for 检查这张，第 1 张, switches to 家长 before it answers, and verifies she stays on 家长 and 检查作业 does not receive the stale photo.
- `j25-upload-blocks-edit` holds a failing upload while a parent edit waits, verifies the edit is not sent and shows 先把没保存的内容保存好。, keeps the held photo with 再试一次 and 不要了 on its card, lists it in the unsaved banner on another day with 再试一次 and 不要了, and saves it on retry.
- `j25-slow-check-form` opens a parent edit form and types while 检查这张 is slow, verifies the form and typed text stay on 今天, and confirms 检查作业 does not receive the stale photo.
- `j25-covered-and-away-notices` verifies a failed upload is shown in the unsaved banner while the parent form covers its card, and a refused removal arriving on another day or in 周 view is shown with 知道了.
- `j25-note-then-slow-check` types a note, taps 检查这张 at once while the photo GET waits past the 600 ms save timer, and verifies 检查作业 still opens with the photo and the note is saved.

## How to get to it (user POV)

1. Open 今天 and tap 记一记 on a task.
2. Under 做完的练习单, tap 拍照 or 从相册选 to add a worksheet photo (up to 6).
3. Tap a thumbnail to zoom it; press Escape or tap 关闭 to close it.
4. Tap 删除第 1 张 under a photo, then choose 删掉第 1 张 or 不删了，第 1 张.
5. Tap 检查这张，第 1 张 to open 检查作业 with that photo loaded; tap 开始检查 there when ready.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J25`. Existing paired tests run at 1280 and 390 px on weeks starting 5 July 2027 in Singapore time; the repair tests run at 1280 px on `2028-04-03`, `2028-04-10`, `2028-04-17`, and `2028-05-01`. All use synthetic `sheet-1.png` and `sheet-2.png` fixtures.

## Gotchas

The retry, blocked-edit, covered-form, and away-refusal tests return HTTP 500 on `POST /api/tasks/:id/days/:day/photos` or `DELETE /api/tasks/:id/days/:day/photos/:name`, and check that only those expected browser errors occurred.
