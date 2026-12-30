# J11 拍照读题 and the family knowledge notebook

The photo step checks that the lesson reports figures off by default.

The child opens a photo without starting a chat. Every complete question on the photo is read (D67); she goes question by question with 下一题. The inaccurate keywords section is removed. 读原文 is highlighted, and there is an on-page video explanation toggle. The child can save a word from an option to 知识库 with 记为生词 and save a question to 学习情况 using 记为待复习题.

## Sub-features

- `j11-photo-resilience` shows progress as soon as she picks a photo and a timing hint after 15 seconds. A partial page shows `题目列表` with the usable questions and the unreadable label marked `没读清楚`, plus the banner asking for a closer photo; tapping row 1 opens the question. The browser journey captures `1 slow-full-page` and `2 partial-page`.
- `j11-notes-only` shows study notes one by one with 读原文 / 听讲解, 上一步 / 下一个知识点, and a friendly end line saying this page has only key points, with no question card, answer box, 下一题, or 0 / 0 text. The browser journey captures `1 notes-only-first` and `2 notes-only-nav`.
- `j11-two-passages` reads both numbered passages on `s21-two-passages.png` at 1280 and 390 px: exact passage text, focus `20` opens the second passage, `下一题` moves to the other in rotated order, `读题目和选项` reads aloud via `/api/speak`, no websocket and no console errors. Journey: `J11 reload then read both numbered passages`.
- `j11-progressive-math` starts with the printed English and 读题目和选项. The Chinese translation is not on the screen.
- `j11-pending` shows reading progress and prevents duplicate requests on desktop and phone.
- `j11-photo` starts reading as soon as a photo is picked. 重新识别 reuses it; a matching question number in 想看哪一题 opens that question directly (even with 知识点). Otherwise a page with 2+ rows opens `题目列表` first. Unclear snapshots and server connection failures show evident warning banners.
- `j11-questions` (D67) shows 第 k / N 题 with the question and every option open. A tap that opens a question reads it and all its options aloud (English in English); highlighted 读原文 / 读题目和选项 reads them again. 下一题 is on every step of a question that has a next one. Each sub-question (1)(2)(3) is its own question (D71): the card adds the paper's number ("第 2 / 2 题 · 纸上第 2(1) 题"), and 想看哪一题 accepts "2(2)".
- `j11-points` (F4, R61) teaches the page's knowledge boxes (知识点总结, 解题方法提示) first, like a teacher: each box as printed, its explanation, highlighted 读原文 / 听讲解, then 学会了，看题目. On multi-row pages `题目列表` appears under the knowledge box instead of the first question's card. Math skips these boxes.
- `j11-meaning` opens 帮我读懂 from the question. The whole meaning stays hidden until the talk is done, and 帮我读懂 closes when the question changes.
- `j11-figure-race` (R196, behind `FIGURES_ENABLED`, off by default, so this case runs on a private server with the flag explicitly on): with a diagram question whose crop is still uploading, reading aloud stays usable while 记为待复习题 waits; once the crop settles, 记为待复习题 enables and no voice socket ever opens. Journey: `J11 figure-race` (steps 1 no-mic-while-crop-uploads, 2 crop-settles-for-review).
- `j11-audio-replace` retires pending audio immediately when replacing photo A with photo B and back to A on the same mounted page (desktop, tablet, and 390 px phone).
- `j11-review-receipt` (R184, `reading.receipt.source`) shows **已手动加入学习情况** after a confirmed 记为待复习题. The receipt stays with that question through navigation. Failed saves show 没能记下来 and can be retried.
- `j11-notebook` saves a word from an option as 还不认识, persists 已学会 after reload and passes the topic to practice.
- `j11-teaching-context` (T128) Photo reading carries no saved notes and makes no pick call. Journey: `J11 reading-notes` (step 1 photo-no-note).
- `j11-video` An on-page `开启视频讲解` toggle (synced with `/api/settings`) enables the 5-second demonstration button in 拍照读题; off by default (B2).

## How to get to it (user POV)

Open 拍照读题 → 从相册选. Learn each 知识点 with highlighted 读原文 and tap 学会了，看题目: question 1 is read with its options. Optionally enable 开启视频讲解. Tap 帮我读懂, save a word with 记为生词, or save the question with 记为待复习题. Tap 下一题 for the next question. For review, open 家长 → 知识库, find the word and choose 已学会 or 生成练习单.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J11 '` with the synthetic seed. See `qa/e2e/journeys/j11-reading.spec.ts`.

1. Pick `sheet-7.png` (two questions). Check 先学知识点, highlighted 读原文, tap 学会了，看题目, verify 第 1 / 2 题, open options, no 看关键词 button, and test toggling 开启视频讲解 on and back off.
2. Tap 帮我读懂 (checking the hidden meaning stays absent). Save option word `a fruit` as 生词, click `记为待复习题` and check `已手动加入学习情况` while verifying the question never appears in `/api/knowledge`.
3. Tap 下一题: 第 2 / 2 题 · 纸上第 2(1) 题, only question 2 on screen, and 帮我读懂 has closed.
4. At 390 × 844 enter 第2题 and retry without picking a new file (question 2 opens directly). Tap 帮我读懂 and verify no horizontal scroll.
5. In 知识库 change `a fruit` from 还不认识 to 已学会. Reload to confirm persistence.
6. Generate practice for `a fruit`. Check six printable questions.

## Gotchas

- Start fresh. Reusing an already learned word preserves its status.
- The optional HappyWan clip is five seconds at 480P. Creation and polling have separate mocked route tests. See `docs/video-demonstrations.md`.
- Read buttons show 正在准备朗读… while audio is loading. Other read buttons wait with 请稍等… and a spinner. Failed connections and unclear photos render evident `.alert-banner` warnings.
