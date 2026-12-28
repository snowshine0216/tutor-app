# J25 Worksheet photos

The child can attach photos of a finished worksheet to a task on a given day, zoom any thumbnail, remove a photo after confirming, retry a failed upload, and send a saved photo straight to 检查作业 without grading it before she taps 开始检查.

## Sub-features

- `j25-add-zoom-remove` adds two synthetic worksheet photos before marking the task done, zooms one in a modal dialog closed with Escape, confirms both survive a reload and stay absent on another day of the same repeating task, cancels one removal and confirms another.
- `j25-retry-upload` returns one HTTP 500 on upload, keeps 照片没保存。 and the chosen photo for 再试一次, and confirms the photo survives a reload after retry.
- `j25-check-this` taps 检查这张 to open 检查作业 with that photo loaded, makes no `/api/grade` request until she taps 开始检查, and then grades the sheet normally.

## How to get to it (user POV)

1. Open 今天 and tap 记一记 on a task.
2. Under 做完的练习单, tap 拍照 or 从相册选 to add a worksheet photo (up to 6).
3. Tap a thumbnail to zoom it; press Escape or tap 关闭 to close it.
4. Tap 删除 under a photo, then choose 删掉 or 不删了.
5. Tap 检查这张 to open 检查作业 with that photo loaded; tap 开始检查 there when ready.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J25`. Each test runs at 1280 and 390 px on its own weeks starting 5 July 2027 in Singapore time, using synthetic `sheet-1.png` and `sheet-2.png` fixtures.

## Gotchas

The retry test returns one HTTP 500 per viewport on `POST /api/tasks/:id/days/:day/photos`, and checks that only those expected browser errors occurred.
