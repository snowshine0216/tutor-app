# J30 帮我读懂

拍照读题 opens a maths question printed in English with the printed English and 读题目和选项. 帮我读懂 starts a short talk. The whole meaning stays off the page, out of the replies and out of the spoken lines until the talk is done. The journey runs with follow-up off.

## Sub-features

- `j30-open` shows the printed English and reads it with 读题目和选项. The Chinese translation is not on the screen.
- `j30-voice` finishes a maths-in-English talk by voice when `按住说话` is OFF: key words, remember, her own sentence, then the whole meaning; with default-ON `按住说话`, one microphone opens on `帮我读懂`, the full-width button shows the floating wave panel and red slide-up cancel, release shows the green `…` bubble before sending via `/api/talk/transcribe` without opening `/ws/read-understand`, and a real touch hold (`hasTouch` + CDP touch events) succeeds with Safari audio gating enabled.
- `j30-typed` finishes an English talk by typing and tapping: a forgotten word with 记为生词, 怎么做, the hard step, then the whole meaning.
- `j30-hold` checks that the whole meaning is nowhere on the page, in no `/api/read` or understand reply and in no spoken text before the end.
- `j30-chat` shows her spoken words in a right-hand bubble, keeps 读题目和选项 from spinning while the tutor speaks, and at the end offers forgotten words as 这些词再记一记.

## How to get to it (user POV)

- 拍照读题 → 从相册选. For English, tap 学会了，看题目. Tap 帮我读懂. Speak, type in 你的回答, or tap a piece. 再说一遍, 我不懂 and 结束 stay on the talk.

## Driving it with Playwright

- Run `QA_PORT=8897 npm run -s verify:e2e -- j30-read-understand`. J30 starts its own fake server. The voice case uses a private server whose fake recognition returns the child's lines in order.
- At 1280 and 390 pixels, open `read-math-en.png` and finish by voice, then open `sheet-7.png` and finish by typing and tapping.

## Gotchas

- The default fake voice always hears `今天去公圆玩`. The voice case needs the private `read-understand-voice` server.
- `/api/read` already leaves the meaning out. The talk replies must do the same until the last step.
