# J1 Check a math sheet

The readings step checks that the grade reports figures off by default.

The child picks a photo of her math worksheet on 检查作业. 喵老师 reads every answer and shows "我看到你写的是 …" for
each one, with the unsure readings in yellow so she can fix a misread before anything is marked. After she confirms,
the sheet is marked: the calculator re-checks every math item, and her attempts are saved. A wrong item offers 讲给我听,
which reads the hint first. Tap 我试过了，下一步 to hear one more step at a time.

## Sub-features

- `j1-pick` picks a photo (从相册选 or 拍照) and shows a preview; 开始检查 enables.
- `j1-read` shows one reading per item, and only the low-confidence ones are yellow (`unsure`).
- `j1-confirm` marks after 都对，开始批改, saves the attempts, and shows the score and 已用计算器复核 tags.
- `j1-explain` shows the first hint on 讲给我听 for a wrong item (`/api/explain`, read aloud via `/api/speak`). Each item is explained with its own knowledge note, or none (F08): one short extra model call per item (用途 挑选知识点, not retried) picks its notes, and a keyword search stands in for an item whose call fails or runs out of time (10 seconds a call, 12 for the whole step). `/api/explain` honours a `knowledgeId` when one is sent, but no page sends one yet, so a link saved by the parent does not reach the explanation. A hint that gives the answer is dropped (T148): the written fallback then starts with the first step.
- `j1-explain-note` (T111): with two saved notes, the wrong 7 + 6 has made its one 挑选知识点 call and its explanation call while the readings are still being confirmed. After 都对，开始批改 and 讲给我听 the explanation opens with no second call; its prompt carries the whole picked note, which the keyword search would not have chosen, and not the other one. It runs on a private server (empty database) with a scripted pick. Journey: `J1 explanation note` (steps 8 note-picked-before-talk, 8 explanation-with-note).
- `j1-stream-read` (T125): streamed read-aloud starts playing (after a ~0.5 s buffer) before a held `/api/speak` response completes on a private fake server, and returns the button to idle after release and drain. Journey: `J1 stream-read` (steps 1 playing-before-complete, 2 idle-after-end).
- `j1-figures-off` (T108): `FIGURES_ENABLED` is off by default. A synthetic diagram sheet (its scripted reply carries a region) is checked, confirmed and saved with no crop preview, no 调整配图 / 补充配图 / 配图缺失 text, no `POST /api/figures` (a route spy counts zero), no figure in the saved attempt, and no figure cell or retention note in 学习情况; `GET /api/attempts/:id/figure` is a 404. It runs on a private server whose flag is set explicitly off (`qa/e2e/figure-world.ts`). Journey: `J1 figures-off` (steps 1 diagram-sheet-readings, 2 save-and-history).

## How to get to it (user POV)

- Open the app (今天 opens first) and tap the 检查作业 tab (`/check`).
- Tap 📷 拍照 (camera on iPad) or 🖼️ 从相册选 (photo library), then 开始检查.
- On the results, tap 讲给我听 on a red item, or 练一练 to practise it (J3).

## Driving it with Playwright

Preconditions:

- A fresh fake-mode instance (Playwright's own, or `launch.sh` + `doctor.sh` exit 0).
- Photo `qa/fixtures/images/sheet-1.png` (加法练习, 5 items). Its scripted reply reads item 2 (`7 + 6 =`) as `12` at confidence 0.6.
- Spec: `qa/e2e/journeys/j1-check.spec.ts`. Run: `npm run verify:e2e -- --grep 'J1 '`.

- **Open the page.** Go to `/check`. The button `开始检查` is disabled.
- **Pick the photo.** Set `input[type=file]:not([capture])` (从相册选) to `sheet-1.png`. A preview image appears in `.drop img`.
- **Read it.** Click `开始检查`. Five `.items .it` cards appear with `我看到你写的是`. Exactly one is `.it.unsure`, and its textbox holds `12`.
- **Confirm.** Click `都对，开始批改`. `POST /api/attempts` returns `{ saved: 5 }`. The page shows `答对 4 / 5 题`, and the one `.it.bad` has the `已用计算器复核` tag while the answer stays hidden.
- **Explain.** Click `讲给我听` in the red card. `.it.bad .ex` contains `凑成 10` and the hint `7 还差几个就凑成 10 了？`. The written fallback shows `应该是 13`.
- **Proof.** Screenshots `01-check-page` … `05-explanation`, `video.webm`, `trace.zip`, console errors = 0, in `qa/runs/<time>-<sha>-e2e/journeys/j1-check-*/`.

## Gotchas

- The app re-encodes photos to JPEG (max side 1600), so the scripted reply is found by pixel size, not by hash. A new
  fixture image needs a size that no other fixture has.
- A reused instance caches a graded photo, and the status line then says `这张照片之前批改过`. Assert marks, not the status line.
- The scripted math explanations come from `qa/fixtures/replies/explain.json`. J1 verifies the hint. J6 exercises the next-step button.
- Changing `web/` needs a rebuild before driving: `npm run verify:e2e` builds; `launch.sh` builds; `QA_REUSE=1` does not.
- The confirm step must come before marking (CLAUDE.md non-negotiable). A journey that clicks through without checking
  the `unsure` card misses the most important behaviour of this page.

### Confirmation and stored calculator result (B12)

`J1 B12 confirmation gates homework writes and the dashboard retains the calculator result` verifies that the unconfirmed photo changes no history. Confirmation stores the first written 12 for 7 + 6, with calculator answer 13. The dashboard retains one row after reload on desktop (1280 px) and phone (390 px).
