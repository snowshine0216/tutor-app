# J19 Finish the worksheet first

The child can read her worksheet one question at a time using the question list, 下一题, 上一步, reading aloud, 帮我读懂 and 记为待复习题.

## Sub-features

- `j19-read-to-end` reads a synthetic photo with a knowledge point, question list and two questions. 读原文, 读题目和选项, 下一题, 上一步, 回到题目列表, 帮我读懂 and 记为待复习题 all work, and the vocabulary and video controls remain available.
- `j19-no-followup` verifies a stale saved auto-voice choice in localStorage starts no microphone or old reading/voice network request. The question box and typed, voice and auto-voice controls are absent.
- `j19-video-copy` checks that the video setting still appears in 设置 without obsolete chat instructions.

## How to get to it (user POV)

2. Tap 拍照读题 and select the worksheet photo from the album.
3. Tap 读原文, then 学会了，看题目 and 读题目和选项. Tap 下一题, open 帮我读懂, close it, tap 记为待复习题, tap 上一步 and 回到题目列表.
4. Go to 家长 → 设置 and read the 视频小演示 setting.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J19`. It uses `sheet-7.png` against the shared fake-mode server and takes screenshots at 1280 and 390 px. Both cases check for zero console errors and zero requests to removed reading or voice endpoints.

## Gotchas

The stale auto-voice choice is planted in localStorage before the photo so the journey can verify it starts no microphone or voice socket.
