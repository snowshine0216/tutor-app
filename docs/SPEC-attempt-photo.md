# T127 The worksheet photo in 学习情况

Status: first version (faab96a) accepted by the parent on 2026-12-25 ("accept"). Added after reviews (43ebe97) and accepted by the parent on 2026-12-26 ("Agree, committed"): the details of P4, P5, P6 and P9, and the limits after the fourth. On 2026-12-26, the parent accepted ("agree, committed") the changes made after the last review (224309f) to P2 (the page says that pictures stay), the wording of P11, the limit on backups, and the rules in `docs/SPEC-offsite-backup.md` to copy `photos/` and allow an empty or missing `trace/` when `photos/` has files. Fixed after a further review on 2026-12-26, within the accepted rules: a choice that may belong to another question is kept, and a practice row used by 拍照读题 keeps its photo; one limit added and one made exact. Tasks: [todo-attempt-photo.md](../tasks/todo-attempt-photo.md).
T108 (one crop per question, `FIGURES_ENABLED`) stays paused and off. This feature does not use its tables, routes or flag.

## 1. Problem

答题记录 shows a question without its picture, so "不能滚动，只能推动的是（ ）" cannot be understood later. The photo is already on the
server: `keepImage` writes every photo sent to a model to `<dataDir>/trace/<sha256>.<ext>`, and a homework row's `worksheet_id` is
the first 16 characters of the same hash. Nothing links them, 清除调用记录 deletes the photo, and 编辑 has no picture field.

## 2. What the parent gets

- A row saved from 检查, voice homework or 拍照读题 shows a small picture of its worksheet page. A tap enlarges it.
- 编辑 has 配图: 添加图片 or 换一张, and 移除图片. It works on every row, also practice and rows with no photo.
- Rows saved before this feature get their photo at the next server start, if the file still exists.

## 3. Rules

| # | Rule |
|---|---|
| P1 | The picture is the whole page. No crop, no model call, no prompt change |
| P2 | Pictures live in `<dataDir>/photos/<sha256>.<jpg/png/webp/heic>`, apart from `trace/`. 清除调用记录 never removes them, and the page says so before and after clearing |
| P3 | `attempt_photos` has one line per row: `attempt_id`, `file`, `origin` (`sheet`, `parent`, `none`). `none` (file `''`) means the parent removed it |
| P4 | Automatic linking only fills rows without a line. It never changes `parent`, `none` or an existing `sheet`. The parent's choice belongs to the photo and the question. A row without a line walks the other active rows of its photo, from 检查 and 拍照读题 alike and whatever their subject or mark, save by save from newest to oldest. Newer saves count too, because an older row that was hidden can be shown again. In each save try the exact original question text, then the unique `sameQuestion` match. Only rows with a line count: a near-duplicate that 答题记录 hides, or a row that was never linked, has no line and is skipped. The first save that has a match decides (`parent` with a file on disk or `none` is carried over; `sheet` or a missing file means the sheet page). If another visible row of the new save also fits the same old row (exact or `sameQuestion`), carry over nothing (sheet page), unless this row has the exact text. A row with two photos (P6) looks for a choice on both before it gets a page. `none` lines stay when files are cleaned up, and carry over. When the parent changes a picture, hidden rows of other saves with the same photo and question lose a line that says something else, so a row that is used or shown again takes the newest choice. A hidden row keeps its line when it is unclear which visible row it belongs to. Deleting a row deletes its choice |
| P5 | One function links: every visible homework row (`latestHomework`, the same visibility rule P9 uses), and every practice row that 拍照读题 used again, without a line whose source photo still exists. It runs at server start and after each save. It costs no model call. A failure is logged and never fails the save or the start, and one bad file never stops the other rows |
| P6 | Source photo of a 检查 or voice row: the trace file whose name starts with `worksheet_id`, which must be exactly 16 lower-case hex characters. Of a 拍照读题 row: `reading_sessions` (newest first) → lesson ID → the photo name in the newest `read` line of the usage ledger. A row saved before `reading_sessions` existed names its lesson in its own ID (`reading-<lesson>-<n>`). When a reading uses a 检查 row again, a choice on the reading photo counts when the own photo has no carried choice, and the page of the reading counts when the own photo gave neither a carried choice nor a page. Linking records the first 16 characters of the reading photo's hash in `attempt_sources` when that photo decided or nothing was filled, so P4 still works after 清除调用记录. A row without `worksheet_id` records its reading photo before linking. A practice row with a picture line also gets its first available reading photo recorded. A 拍照读题 row that already has a picture line does not. |
| P7 | A read (list or picture) never writes or deletes anything |
| P8 | A file is served only while an active (not deleted) row uses it. A task photo line also makes a file servable |
| P9 | Deleting rows, 换一张 and 移除图片 delete the old file once no visible row uses it, and delete in the same transaction every `sheet`/`parent` line that names that file (`none` lines stay). Visible means shown by 答题记录 (`latestHomework`): an older check of the same sheet, hidden behind the newer one, does not keep a file. Files go after COMMIT; a failed removal is logged and the reply stays 200. A failed database write after an upload removes the new file unless a line uses it. A task photo line also keeps the file, and a task action never deletes a file an active question row names |
| P10 | An upload is a JPEG of at most 4 MB and 2,048 px a side, checked by the server (`inspectJpeg`). The page converts any chosen photo first (`shrinkPhoto`) |
| P11 | This feature sends no photo and no photo name to the voice provider or Phoenix. A photo goes to a model only when someone ticked or uploaded it for that worksheet (decided by the parent 2026-12-28, [SPEC-today-and-worksheets](SPEC-today-and-worksheets.md) part B). A sheet page has the same file name as in the call records, and the older export (T124) already puts that name in its Phoenix links |

## 4. Interface

- `GET /api/attempts`: a row with a picture has `photo: { url }`. Without one the field is absent.
- `GET /api/photos/:name`: the bytes, `private, max-age=86400` like the call-record photos; 404 when P8 fails or the name is not `<64 hex>.<ext>`.
- `PUT /api/attempts/:id/photo` `{ image, mime: 'image/jpeg' }` → `{ photo: { url } }`. 400 bad image, 413 too large, 404 unknown or deleted row.
- `DELETE /api/attempts/:id/photo` → `{ removed: true }`; also right when there was none. 404 unknown or deleted row.
- `/api/grade` keeps the photo itself, also when the marks come from the cache and the trace was cleared.

## 5. Page

- Row: a thumbnail under the date line. Loading fails: 图片暂时打不开 with 重试, which asks for the same picture again. No picture: nothing.
- Enlarged: a dialog (Escape, 关闭, tap outside) that fits the width. 放大 shows it at full size and lets her scroll; 缩小 goes back.
- 编辑: the picture change is previewed and only saved with 保存修改; 取消编辑 drops it. If no text field changed from the last saved text (initially the opened row), no `PATCH` is sent and the picture change runs directly (with unchanged text and `keep`, the form closes without any request, refreshing the list if text was already saved). If the text changed and saves and the picture does not, the form stays open, says 图片没保存, remembers that saved text for later comparisons, and a second 保存修改 tries again.
- Works at 1280 and 390 px without sideways scrolling.

## 6. Limits

- Several rows of one sheet show the same page. The parent finds the question on it, or uploads a smaller picture.
- A photo cleared from the call records before this feature first starts cannot be recovered.
- Deleting a row does not delete the copy in the call records; 清除调用记录 does, as today.
- The nightly backup copies the database only. The weekly encrypted off-server copy (T130) holds `photos/` once the parent has set it up and has run the installer again after this feature is merged. Then a lost server disk loses the pictures added since the last good copy; until then it loses all that were not copied by hand.
- There is no sweep that deletes unreferenced files in `photos/` at start or on a timer: after a restored backup, such a sweep would delete real pictures.
- Photographing a sheet twice makes two photos. Deleting the visible row removes only its own; the older one stays in `photos/`, is served at its address and no page shows it. The same goes for an upload on a question that a later check no longer finds, and for a sheet page that only a hidden older row still names.
- A row saved after its photo was cleared from the call records gets no picture unless an earlier choice of the parent carries over. The parent can add one. If the parent changes the picture of such a 拍照读题 row, that choice is not carried over, even when that row is later used for another photo.
- Two questions with the same words on one photo count as one question, also when their options differ. A picture chosen for one can show on the other.
- If the same question of one photo is shown twice, for example under two subjects, each row keeps its own picture and the newest one decides for the next row.
- Another photo of the same question is another picture, except as below. A row first saved from one photo and used again for another keeps its first picture or the choice made on it, and a removal on a row of one photo does not count for a row of the other.
- A 检查 row without a picture line that is read again from another photo takes a choice already made on that other photo whenever its own photo has no carried choice, also when its own page is still there. If neither photo has a carried choice, it takes that other page only when its own page cannot be copied. When it takes that choice or that other page, the row belongs to both photos, so a choice on that row can also be carried to the next check of its own photo.
- A 拍照读题 row whose picture line was dropped as a hidden row is linked again from its newest reading photo. When it was read again from another photo first, that is the other photo, and the row then belongs to that photo only.
- 拍照读题 saves each question on its own, so the check "it is unclear which visible row it belongs to" does not see the other questions of the same reading; when two of them both fit one older wording, both can take its picture, and removing one can delete the older upload.
- When one check holds two questions with a line that both fit a third wording, that check is skipped and the check before it decides, so an older choice can return. This also happens when the third wording itself was hidden in that check.
- With `FIGURES_ENABLED` on (off today), two questions with the same words and different figures are both shown, but P4 compares words only: after a re-check both can get the picture chosen for one of them. This must be solved before the flag is turned on.
- If a save reaches the server but its answer is lost, the form does not know that the text was saved; closing and opening 编辑 shows the saved text.
- If the parent has 编辑 open while the same sheet is checked again, the change goes to the older row, which 答题记录 no longer shows. The list still shows the previous picture. The parent opens the new row and changes it there.
