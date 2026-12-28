# J19 Finish the worksheet first

With follow-up off, the child can read her worksheet one question at a time and finish it before asking the tutor to check it.

## Sub-features

- `j19-talk-redirect` keeps the chat tab hidden while settings load and sends an address-bar visit to `/talk` to 检查作业.
- `j19-read-to-end` reads a synthetic photo with a knowledge point and two questions. 读原文, 读题目和选项, 下一题, 看整句意思 and 听讲解 work, and the vocabulary, review and video controls remain available.
- `j19-no-followup` verifies the saved auto-mode choice is kept and starts no microphone, `/api/read/ask` request or `/ws/voice` connection. The question box and typed, voice and auto-mode controls are absent.
- `j19-old-page` checks that a refused typed question stays in the box and shows 先把作业写完，再来检查吧。 After a typed retry hits a network error, 语音追问 on the same reading page replaces that error with the finish-first message. A stale `/talk` page shows the same refusal. When settings cannot be read, `/talk` still goes to 检查作业.
- `j19-video-copy` checks that the video setting still appears in 设置 and omits the chat instructions.

## How to get to it (user POV)

1. Open `/talk` directly and wait for 检查作业.
2. Tap 拍照读题 and select the worksheet photo from the album.
3. Tap 读原文, then 学会了，看题目 and 读题目和选项. Tap 下一题, 看整句意思 and 听讲解 on the last question.
4. Go to 家长 → 设置 and read the 视频小演示 setting.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J19`. The journey launches its own seeded fake-mode server with
`TUTOR_FOLLOWUP_ENABLED` unset. It uses `sheet-7.png` and takes screenshots at 1280 and 390 px.
Both cases check for zero console errors.
For the stale reading page, the test supplies an older settings response and aborts one typed request. The private server handles the subsequent voice request with follow-up off.

## Gotchas

The shared QA server has follow-up enabled for the chat journeys. The private J19 server tests the production
default. The saved auto-mode choice is planted before the photo so the journey can verify it survives without opening a microphone.
