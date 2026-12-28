# J4 Talk: check homework by voice

The graded sheet appears without another settings request.

In 聊一聊 she talks to 喵老师. When she asks it to look at her homework, the tutor (the voice model) calls
`check_homework`: the page asks for a photo, grades it, and shows the marks while the tutor talks about them. It asks
her to confirm any reading it is unsure of ("我看到你写的是 …，对吗？"), and her spoken answer is recorded with
`record_attempt`. When the chat ends, the checked sheet is saved as one check.

聊一聊 requires `TUTOR_FOLLOWUP_ENABLED=1`. The shared QA server starts with it on.

## Sub-features

- `j4-photo-resilience` shows progress as soon as she picks a photo, even during a voice notice, and a timing hint after 15 seconds. A partial grade opens with the usable questions and passes skipped labels to the tutor for a closer photo. The browser journey captures `1 slow-full-page` and `2 partial-page`.
- `j4-notes-only` handles a study-notes-only photo: shows the key points with a line saying there are no questions, teaches them one at a time (English first for English notes) without mentioning scores or question 1, and saves no attempts. When a question was cut off in the photo, it names that question and asks for a new photo instead of saying there are none (unit-tested). The browser journey captures `1 notes-only-sheet` and `2 notes-only-saved-none`.

- `j4-full-passage` checks the complete story and ordered options returned by read_sheet_text.
- `j4-math-turns` checks math classification, Chinese-only reading and one hint per explicit request in one continuing math session.

See the [reading eval guide](../reading-eval.md) for model and voice evidence beyond the scripted journey.

- `j4-live` starts the chat (🎙️ 开始聊天 → `说吧，老师在听！`); the mic streams 16 kHz audio over `/ws/voice`.
- `j4-ask-photo` handles a `check_homework` call: the status reads `拍一张作业照片给喵老师看吧 📷`, with 拍作业 / 从相册选 / 先不拍.
- `j4-sheet` shows the graded sheet on screen (`.talk-panel`, an unsure reading marked `？`), and the tutor asks to confirm it.
- `j4-confirm` turns her spoken correction into `record_attempt(homework, id, answer)`: the mark updates, and the captions show both sides.
- `j4-save` saves nothing during the chat; 结束 saves the sheet's attempts once (relay `flush`).
- `j4-new-photo` (F6, R62) Every photo taken during the chat starts a new conversation about it: the page sends `{type:'sheet'}`, the
  relay saves the previous sheet, opens a fresh voice session that holds only the new sheet, and sends `reset` (captions and panels
  clear). The sheet panel sits at the top, with the knowledge boxes (`.talk-notes`) and each question's options.
- `j4-answer-not-command` (F7, R58) Words that repeat an option of the open question ("Take a photo.") are her answer:
  `check_homework` is refused in code and the tutor records it. Covered by the runner and relay tests.
- `j4-options` On matching sheets, expand 右边的选项 to review the printed column. The `read_sheet_text` tool returns the current sheet's questions, options, notes and right column in printed order and clears them on replacement. The runner test in `backend/src/voice/tools/runner.test.ts` covers this separately from the J4 microphone script.
- Not driven yet: 先不拍, barge-in, 静音, 老师停一下, make_practice by voice, get_learner_summary.

## How to get to it (user POV)

- Tap the 聊一聊 tab, then 🎙️ 开始聊天, and say "帮我看看作业". Pick the photo when asked, and answer the tutor's questions.

## Driving it with Playwright

Preconditions:

- A fake-mode instance. Its voice is `scriptedVoice()` (`qa/e2e/fake-voice-script.ts`): a session whose first line lasts ≥ 2.5 s runs the
  `homework` script (check_homework, then record_attempt for item 2 = 13). A session opened for a new photo runs the `photo` script:
  it opens by confirming the sheet's first unsure reading, then records item 2 = 13.
- `test.use(MIC_LAUNCH)` and `injectMic(page)` from `qa/e2e/journeys/mic.ts`; the lines are `qa/fixtures/audio/{check,thirteen}.wav`.
- Spec: `qa/e2e/journeys/j4-talk-homework.spec.ts`. Run: `npm run verify:e2e -- --grep J4`.

- **Live.** On `/talk`, click `🎙️ 开始聊天`; the page shows `说吧，老师在听！`.
- **Ask.** `sayLine(page, 'check.wav')`. The captions show `帮我看看今天的数学作业`, the status reads `拍一张作业照片给喵老师看吧 📷`, and `先不拍` is visible.
- **Photo.** `pickPhoto(page, 'sheet-1.png')`. `.talk-panel h3` reads `加法练习`, with 5 `.talk-list li`, and the `li.unsure` shows `12`. The captions show `我看到第 2 题你写的是 12，对吗？` (the new session's `photo` script) and no longer the request.
- **Confirm.** `sayLine(page, 'thirteen.wav')`. The captions show `是十三。` and `对啦，是 13！这张作业全对，真棒！`, no `li.unsure` remains, and item 2 shows `13`. No attempt is saved yet.
- **New photo.** `pickPhoto(page, 'sheet-2.png')` (PhotoOffer). `.talk-panel h3` reads `减法和填空`, the captions show `我看到第 1 题你写的是 8，对吗？` and nothing of the first photo's chat, and exactly 5 attempts are saved, including `{ question: '7 + 6 =', student: '13', right: true }`.
- **End.** Click `结束`. 8 attempts in all: the second sheet's 3 settled answers are added (its 2 wrong readings were never confirmed).
- **Figures (R195; behind `FIGURES_ENABLED`, off by default: off, the page stages nothing and a voice save binds no crop and records no missing or pending marker).** The server records which graded occurrences are diagrams or unplaced figures; a voice save records an uncertain figure as missing and binds a staged diagram crop, while the sheet handed to the voice model carries no figure data. Proved by `backend/src/routes/voice-figure.test.ts` (grade → tools → database); the browser does not assert it.

## Gotchas

- Headless Chrome needs `--disable-audio-output`, or its audio clock stays at 0 and the mic sends nothing (`MIC_LAUNCH`).
- The fake voice ends an utterance after 700 ms of quiet; `sayLine` resolves when the clip ends, so expect a short delay before the caption.
- `/api/summary` de-duplicates homework by question (the seed has the same questions), so count saved rows by `ts`, not by the summary total.
- `/api/attempts` has no `result=all`: leave `result` out for all rows.
- Red checks done: without `tools?.flush()` in `backend/src/voice/relay.ts`, step 5 finds 0 rows.
