# J1 Check a math sheet

The child picks a photo of her math worksheet on 检查作业. 喵老师 reads every answer and shows "我看到你写的是 …" for
each one, with the unsure readings in yellow so she can fix a misread before anything is marked. After she confirms,
the sheet is marked: the calculator re-checks every math item, and her attempts are saved. A wrong item offers 听讲解,
which shows (and reads aloud) a step-by-step explanation and a hint.

## Sub-features

- `j1-pick` picks a photo (从相册选 or 拍照) and shows a preview; 开始检查 enables.
- `j1-read` shows one reading per item, and only the low-confidence ones are yellow (`unsure`).
- `j1-confirm` marks after 都对，开始批改, saves the attempts, and shows the score and 已用计算器复核 tags.
- `j1-explain` shows the explanation and hint on 听讲解 for a wrong item (`/api/explain`, read aloud via `/api/speak`).

## How to get to it (user POV)

- Open the app and tap the 检查作业 tab (`/check`, the default child page).
- Tap 📷 拍照 (camera on iPad) or 🖼️ 从相册选 (photo library), then 开始检查.
- On the results, tap 听讲解 on a red item, or 练一练 to practise it (J3).

## Driving it with Playwright

Preconditions:

- A fresh fake-mode instance (Playwright's own, or `launch.sh` + `doctor.sh` exit 0).
- Photo `qa/fixtures/images/sheet-1.png` (加法练习, 5 items). Its scripted reply reads item 2 (`7 + 6 =`) as `12` at confidence 0.6.
- Spec: `qa/e2e/journeys/j1-check.spec.ts`. Run: `npm run verify:e2e -- --grep J1`.

- **Open the page.** Go to `/check`. The button `开始检查` is disabled.
- **Pick the photo.** Set `input[type=file]:not([capture])` (从相册选) to `sheet-1.png`. A preview image appears in `.drop img`.
- **Read it.** Click `开始检查`. Five `.items .it` cards appear with `我看到你写的是`. Exactly one is `.it.unsure`, and its textbox holds `12`.
- **Confirm.** Click `都对，开始批改`. `POST /api/attempts` returns `{ saved: 5 }`. The page shows `答对 4 / 5 题`, and the one `.it.bad` shows `应该是 13` with the `已用计算器复核` tag.
- **Explain.** Click `听讲解` in the red card. `.it.bad .ex` contains `凑成 10` and the hint `7 还差几个就凑成 10 了？`.
- **Proof.** Screenshots `01-check-page` … `05-explanation`, `video.webm`, `trace.zip`, console errors = 0, in `qa/runs/<time>-<sha>-e2e/journeys/j1-check-*/`.

## Gotchas

- The app re-encodes photos to JPEG (max side 1600), so the scripted reply is found by pixel size, not by hash. A new
  fixture image needs a size that no other fixture has.
- A reused instance caches a graded photo, and the status line then says `这张照片之前批改过`. Assert marks, not the status line.
- The explanation comes from `qa/fixtures/replies/explain.json`, which matches every explain prompt and answers item 0.
  On sheets with two or more wrong items, the later ones get an empty explanation, and 听讲解 falls back to `应该是 …`.
- Changing `web/` needs a rebuild before driving: `npm run verify:e2e` builds; `launch.sh` builds; `QA_REUSE=1` does not.
- The confirm step must come before marking (CLAUDE.md non-negotiable). A journey that clicks through without checking
  the `unsure` card misses the most important behaviour of this page.
