# J4 Talk: check homework by voice

In 聊一聊 she talks to 喵老师. When she asks it to look at her homework, the tutor (the voice model) calls
`check_homework`: the page asks for a photo, grades it, and shows the marks while the tutor talks about them. It asks
her to confirm any reading it is unsure of ("我看到你写的是 …，对吗？"), and her spoken answer is recorded with
`record_attempt`. When the chat ends, the checked sheet is saved as one check.

## Sub-features

- `j4-live` starts the chat (🎙️ 开始聊天 → `说吧，老师在听！`); the mic streams 16 kHz audio over `/ws/voice`.
- `j4-ask-photo` handles a `check_homework` call: the status reads `拍一张作业照片给喵老师看吧 📷`, with 拍作业 / 从相册选 / 先不拍.
- `j4-sheet` shows the graded sheet on screen (`.talk-panel`, an unsure reading marked `？`), and the tutor asks to confirm it.
- `j4-confirm` turns her spoken correction into `record_attempt(homework, id, answer)`: the mark updates, and the captions show both sides.
- `j4-save` saves nothing during the chat; 结束 saves the sheet's attempts once (relay `flush`).
- `j4-options` On matching sheets, expand 右边的选项 to review the printed column. The `read_sheet_text` tool returns the current sheet's questions, options, notes and right column in printed order and clears them on replacement. The runner test in `backend/src/voice/tools/runner.test.ts` covers this separately from the J4 microphone script.
- Not driven yet: 先不拍, PhotoOffer (giving a photo before being asked), barge-in, 静音, 老师停一下, make_practice by voice, get_learner_summary.

## How to get to it (user POV)

- Tap the 聊一聊 tab, then 🎙️ 开始聊天, and say "帮我看看作业". Pick the photo when asked, and answer the tutor's questions.

## Driving it with Playwright

Preconditions:

- A fake-mode instance. Its voice is `scriptedVoice()` (`qa/e2e/fake-voice-script.ts`): a session whose first line lasts ≥ 2.5 s runs the
  `homework` script (check_homework, then record_attempt for item 2 = 13).
- `test.use(MIC_LAUNCH)` and `injectMic(page)` from `qa/e2e/journeys/mic.ts`; the lines are `qa/fixtures/audio/{check,thirteen}.wav`.
- Spec: `qa/e2e/journeys/j4-talk-homework.spec.ts`. Run: `npm run verify:e2e -- --grep J4`.

- **Live.** On `/talk`, click `🎙️ 开始聊天`; the page shows `说吧，老师在听！`.
- **Ask.** `sayLine(page, 'check.wav')`. The captions show `帮我看看今天的数学作业`, the status reads `拍一张作业照片给喵老师看吧 📷`, and `先不拍` is visible.
- **Photo.** `pickPhoto(page, 'sheet-1.png')`. `.talk-panel h3` reads `加法练习`, with 5 `.talk-list li`, and the `li.unsure` shows `12`. The captions show `我看到第 2 题你写的是 12，对吗？`.
- **Confirm.** `sayLine(page, 'thirteen.wav')`. The captions show `是十三。` and `对啦，是 13！这张作业全对，真棒！`, no `li.unsure` remains, and item 2 shows `13`. No attempt is saved yet.
- **End.** Click `结束`. Exactly 5 attempts appear with `ts` after the start, including `{ question: '7 + 6 =', student: '13', right: true }`.

## Gotchas

- Headless Chrome needs `--disable-audio-output`, or its audio clock stays at 0 and the mic sends nothing (`MIC_LAUNCH`).
- The fake voice ends an utterance after 700 ms of quiet; `sayLine` resolves when the clip ends, so expect a short delay before the caption.
- `/api/summary` de-duplicates homework by question (the seed has the same questions), so count saved rows by `ts`, not by the summary total.
- `/api/attempts` has no `result=all`: leave `result` out for all rows.
- Red checks done: without `tools?.flush()` in `backend/src/voice/relay.ts`, step 5 finds 0 rows.
