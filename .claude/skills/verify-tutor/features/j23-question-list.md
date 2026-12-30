# J23 Question list in 拍照读题

After a photo is read in 拍照读题, a page with two or more rows (including unread labels) shows 题目列表 in paper order with `第 N 题`, the first words (up to two lines, trimming a shared stem across neighbouring parts of one question), and `看过` once she opens a question. 知识点 stay above the list until she taps a row or `学会了，看题目`. `回到题目列表` returns with focus restored while keeping typed text in 读题追问. Unreadable labels appear in place with `再拍这一题` and `回到整页题目`. A matching `想看哪一题` opens that question directly without reading aloud, and a single readable question shows no list.

## Sub-features

- `j23-list` Heading `题目列表` with the total count (`共 N 题`), real button rows at least 44 px tall, shared-stem trimming on parts like `2(1)` / `2(2)`, unread rows marked `没读清楚`, no meanings or answers, no initial scroll, and no horizontal overflow at 1280 and 390 px.
- `j23-open-and-return` Tapping a row opens and reads that question with focus on its heading; `下一题` moves onward; `回到题目列表` stops active audio/chat/help, focuses the row she came from, marks both rows `看过` across tab switches, and keeps `读题追问` input mounted and intact.
- `j23-retake` `再拍这一题` accepts camera or album photos and keeps the original whole page in memory through failures, `重新识别` and a second retake; `回到整页题目` restores photo, lesson, `想看哪一题`, `看过` marks and pictures with no extra request.
- `j23-focus-and-single` A `想看哪一题` naming a readable question opens it at once (even with 知识点) without auto-reading; a page with exactly one readable row shows no list and no `回到题目列表`.
- `j23-long-page-24` A page with 24 questions (via the real `/api/read` and `/api/read/ask` routes, limit 30) lists all 24 rows, opens row 24, gets a `读题追问` answer with the 24-item `order`, and returns to row 24 marked `看过` with focus restored.

## How to get to it (user POV)

1. In 拍照读题 choose a multi-question photo. Read any 知识点 above `题目列表`, check `共 N 题`, part previews and `没读清楚` rows.
2. Tap a row (e.g. `第 7 题`), type in `读题追问`, tap `下一题`, then tap `回到题目列表`. Switch tabs and return to verify `看过` stays; reopen `第 7 题` to verify typed text stayed.
3. On a `没读清楚` row use `再拍这一题` (camera or album). After a failure or a close-up result (and `重新识别`), tap `回到整页题目`.
4. Fill `想看哪一题？` with a readable label (such as `第 2(2) 题`) and tap `重新识别` to open it directly. Choose a one-question photo to confirm no list appears.
5. Choose `read-24.png` (24 questions) to see all 24 rows, open `第 24 题`, send a `读题追问` question, confirm the reply arrives (HTTP 200 with a 24-item `order`), and tap `回到题目列表`.

## Driving it with Playwright

`QA_PORT=8898 npm run verify:e2e -- --grep J23` runs both the 1280 px and 390 px cases. Steps 1–5 intercept `/api/read` with synthetic lessons (`j23-whole` with 14 readable questions including `2(1)` / `2(2)`, one 知识点 and skipped `'8'`, plus `j23-closeup` and `j23-single`); step 6 unroutes `/api/read` and uploads `read-24.png` so the real `/api/read` and `/api/read/ask` routes run with a 24-item `order` against the fake server (`qa/fixtures/replies/read-24.json` and `read-ask.json`). Both cases assert zero unexpected errors across the whole run (allowing only the single deliberate HTTP 500 on retake failure).

- At 1280 px and 390 px, check `1 list-*`, `2 open-and-next-*`, `3 back-seen-kept-*`, `4 retake-and-restore-*`, `5 focus-and-single-*`, and `6 long-page-24-*`.

## Gotchas

`再拍这一题` uses `PhotoPick` (both camera and album inputs) inside the skipped row rather than nesting buttons. Taking an ordinary new photo via `拍题目`, `换一张` or `从相册选` clears `回到整页题目`. The question pane stays hidden with `display: none` while the list is shown so `读题追问` keeps its state.
