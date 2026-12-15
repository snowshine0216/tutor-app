# J18 Talk: a silent chat says so and comes back

If her line was the last thing the page heard in 聊一聊 and nothing has come for 8 s, the page shows
`喵老师没听到，再说一次好吗？` and reconnects by itself. The mic, the speaker and the photo on screen stay. The new
conversation is about the same photo. The notice stays until she speaks again. The sheet saved by both connections counts
once in 学习情况, because only the latest check of a sheet counts (D18) (R71, D61–D63).

## Sub-features

- `j18-stall` handles a session that hears her and then sends nothing (her caption stays unfinished): after 8 s the status reads `喵老师没听到，再说一次好吗？`.
- `j18-same-photo` reconnects with the same sheet: the captions restart with the confirm line, and the 5 items stay on screen.
- `j18-counted-once` handles 结束 after the reconnect: the stalled connection saved 4 settled answers and the new one saves all 5. 学习情况 shows the latest check, 5 different questions.
- Not driven here: a link that never reconnects (the chat ends with `连不上喵老师`), a muted mic kept muted after the reconnect, and the server log lines (`backend/src/voice/relay.test.ts`, `seeduplex/provider.test.ts` :: R71).

## How to get to it (user POV)

- 聊一聊 → 🎙️ 开始聊天 → 给喵老师看作业 (a photo) → say something and get no answer for 8 s.

## Driving it with Playwright

Preconditions:

- A fake-mode instance. In a session opened for a photo, a first line of 2.5 s or longer (`check.wav`) runs the scripted `photo-stall` script: her caption `yes go on` is shown unfinished, then nothing more.
- `MIC_LAUNCH` and `injectMic(page)`. Lines: `qa/fixtures/audio/{check,thirteen}.wav`.
- Spec: `qa/e2e/journeys/j18-talk-stall.spec.ts`. Run: `npm run verify:e2e -- --grep J18`.

- **Photo chat.** On `/talk`, click `🎙️ 开始聊天`, then `pickPhoto(page, 'sheet-1.png')`. There are 5 items, and the tutor asks to confirm item 2 (`12`).
- **Stalled.** `sayLine(page, 'check.wav')`: `ol.captions li.cap.open` shows `yes go on`, and within 15 s the status reads `喵老师没听到，再说一次好吗？`.
- **Same photo.** The captions no longer hold `yes go on` and again ask `我看到第 2 题你写的是 12，对吗？`. There are still 5 items, and the page shows `说吧，老师在听！`.
- **Answered.** `sayLine(page, 'thirteen.wav')`: the tutor says `对啦，是 13！…`, and the status is gone.
- **End.** Click `结束`. `/api/attempts` lists 5 attempts since the start (the latest check of the sheet), and all 5 questions are different.

## Gotchas

- The notice clears when she speaks again, not when the tutor does. The new session's confirm line comes within milliseconds, so clearing on the tutor's line would hide the notice before anyone saw it.
- The 8 s wait is real time: the stall step needs a longer timeout than the 5 s default.
- Do not de-duplicate saves across the reconnect. The latest check of a sheet replaces the earlier one in 学习情况 (D18), so a save that skips answers already saved would hide them. A tried-and-reverted D64 did exactly that.
