# J30 帮我读懂

拍照读题 opens a maths question printed in English with the printed English and 读题目和选项. 帮我读懂 opens with every kept key word and its Chinese meaning (with 记为生词), then answers every message freely with the question, key words and recent chat as context. The whole meaning stays off the opening and appears when she asks for it or says 我不懂 a second time. There are no step dots and no tappable pieces.

## Sub-features

- `j30-open` shows the printed English and reads it with 读题目和选项. The Chinese translation is not on the screen.
- `j30-voice` answers three follow-up questions in a row by voice when `按住说话` is OFF, then gives the whole meaning on request; with default-ON `按住说话`, one microphone opens on `帮我读懂`, the full-width button shows the floating wave panel and red slide-up cancel, release shows the green `…` bubble before sending via `/api/talk/transcribe` without opening `/ws/read-understand`, and a real touch hold (`hasTouch` + CDP touch events) succeeds with Safari audio gating enabled.
- `j30-typed` answers three follow-up questions in a row by typing, keeping every word visible with 记为生词, folding the word list after her first message, then giving the whole meaning on request.
- `j30-retry` shows the retry prompt on a failed call and 再试一次 resends the same message event with the same message id without duplicating her message.
- `j30-chat` shows her spoken words in a right-hand bubble and keeps 读题目和选项 from spinning while the tutor speaks.

## How to get to it (user POV)

- 拍照读题 → 从相册选. For English, tap 学会了，看题目. Tap 帮我读懂. Speak or type in 你的回答. 再说一遍, 我不懂 and 结束 stay on the talk.

## Driving it with Playwright

- Run `QA_PORT=8897 npm run -s verify:e2e -- --grep 'J30 '`. J30 starts its own fake server. The voice case uses a private server whose fake recognition returns follow-up questions in order.
- At 1280 and 390 pixels, open `read-math-en.png` and ask follow-up questions by voice, open `sheet-7.png` and ask follow-up questions by typing, and verify failure + 再试一次 and word list folding.

## Gotchas

- The default fake voice always hears `今天去公圆玩`. The voice case needs the private `read-understand-voice` server.
- In `checkFailureAndRetry`, the first `/api/read/understand/event` call is aborted, and `再试一次` must resend the same `child` event with the same message id.
