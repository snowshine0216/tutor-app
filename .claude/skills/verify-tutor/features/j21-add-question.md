# J21 Add a question by hand

学习情况 shows `＋ 添加题目` next to 答题记录, including when there are no records yet. Parents can add a 错题, 做对了 or 只是收藏 question with optional topics and photo; 只是收藏 changes none of the four summary figures, uses its own `收藏` label, and can be revealed if filters hide it.

## Sub-features

- `j21-add-wrong` From an empty 学习情况, adding a 错题 with two topics and a photo persists across reload and appears under the topic filter.
- `j21-saved-stats` Adding a 只是收藏 hides `孩子的答案`, shows `已添加。现在的筛选里看不到它。` with `看看这道题`, displays `自己添加` and `收藏` without `✓`/`✗`, and leaves all four summary figures unchanged.
- `j21-calc-dirty` The calculator refuses `3+5=` with answer `9`, and cancelling dirty input asks `不保存就关闭吗？` in the page without a browser dialog.
- `j21-photo-retry` When only the photo upload fails, the form stays open with `图片没保存，请重试。`, and tapping `保存` again sends only the photo without duplicating the question.
- `j21-topic-focus` Switching 科目 starts topics on page 1 (also when switching back to an earlier subject), pressing Enter in the topic search never submits (and picks the single hit), and keyboard focus moves into the form, to `不保存就关闭吗？`, back to the field that had focus on `继续编辑` (else the first field), and back to the opener button after closing.
- `j21-keep-draft` Replacing unsaved text asks `不保存就关闭吗？`, switching tabs via the menu keeps typed text and keeps the `beforeunload` warning active anywhere in the app (without creating a draft or requiring `crypto.randomUUID`), a slow `保存` / `保存修改` or cancel check after a lost answer keeps the form locked until the answer arrives without overwriting a different id or newer text, a slow picture read stays kept with `正在读取图片…` and keeps the form locked across tab switches until the newest pick ends (or fails/throws), late photo reads are dropped by form opening and pick id, and opening another form clears the previous status line. Failed loads keep open forms mounted.
- `j21-lost-answer` Only a 4xx server response means not stored; 5xx, broken replies and network errors count as answer unknown until the server confirms what it holds. A refused second `保存` keeps that unknown state, `取消` refreshes the list and says what is stored (including when the server holds an older text), and network errors show `连不上，请再试一次。`. In `编辑答题记录`, a lost `PATCH` answer marks the server text unknown so reverting the form and saving still resends `PATCH` (and cancelling asks before closing and refreshes the list, also after switching tabs). In `添加题目`, after a lost picture `PUT` answer, removing or undoing the picture and saving sends `DELETE /api/attempts/:id/photo` before closing (staying open with `图片没保存，请重试。` if `DELETE` fails).

## How to get to it (user POV)

1. Open 家长 → 学习情况 with no records and tap `＋ 添加题目`.
2. Fill in a 错题, pick two topics and a photo, tap `保存`, reload, and filter by topic.
3. Tap `＋ 添加题目`, choose `只是收藏`, fill in the question and optional answer, tap `保存`, then tap `看看这道题`.
4. Try saving `3+5=` with `9`, confirm the calculator alert, then tap `取消` and `不保存关闭`.
5. Add another question with a photo when the photo upload fails once, then tap `保存` again.

## Driving it with Playwright

`QA_PORT=8798 npm run verify:e2e -- --grep J21` runs both the 1280 px and 390 px cases. Each starts a private fake-mode instance, clears existing records, seeds two math knowledge topics, and drives all four steps with `sheet-1.png`.

- At 1280 px, check `1 add-wrong-photo-topics-1280`, `2 add-saved-keeps-kpis-1280`, `3 calc-refuses-and-dirty-cancel-1280`, `4 photo-retry-only-photo-1280`, `5 enter-topic-page-and-focus-1280`, `6 keep-draft-and-confirm-switch-1280`, `7 lost-answer-retry-and-cancel-1280`, `8 keep-unload-and-saving-lock-1280`, and `9 slow-photo-read-lock-1280`.
- At 390 px, check `1 add-wrong-photo-topics-390`, `2 add-saved-keeps-kpis-390`, `3 calc-refuses-and-dirty-cancel-390`, `4 photo-retry-only-photo-390`, `5 enter-topic-page-and-focus-390`, `6 keep-draft-and-confirm-switch-390`, `7 lost-answer-retry-and-cancel-390`, `8 keep-unload-and-saving-lock-390`, and `9 slow-photo-read-lock-390`.

## Gotchas

`GET /api/attempts` uses `source=added` for own questions (excluded from `practice`) and `result=saved` for `只是收藏`. The default 学习情况 view filters `result=wrong`, so newly added `做对了` and `只是收藏` rows show `已添加。现在的筛选里看不到它。` with `看看这道题`.
