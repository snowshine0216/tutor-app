# J28 Teaching talk on 检查作业

After the marks, 喵老师 prepares the wrong or blank question for a short talk. She reads each line and listens for a reply. The child can also type or tap.

## Sub-features

- `j28-hide` keeps the key out of the child JSON and result until reveal. J6 separately checks hidden 语文 character help.
- `j28-talk` checks the opening recording and a typed interruption in maths, English keywords in a maths question, and an English talk that switches to Chinese on 我不懂.
- `j28-voice` tests default-ON `按住说话` (`pushToTalk: true`) with one microphone opened on `讲给我听`, full-width button, floating wave panel (`松开发送 · 上滑取消` / red `松开取消`), short-tap and slide-up cancel checks, green `…` bubble on release, holding while a request is running, a real press-and-hold `POST /api/talk/transcribe` turn, diagnostic `POST /api/talk/mic-report` on failed holds, and zero `/ws/check-talk` connections. Turning `按住说话` OFF in `设置` restores the always-on recognition socket: the child interrupts the opening line, asks why, and finishes the maths talk by voice while duplicate transcripts and unsolicited model output stay out of the page. The fake provider also hears a sound and repeats each finished reply: the page is told that speech ended, and still says the next line.
- `j28-restart` reloads the check, starts again and checks that 结束 keeps the answer hidden and 看答案 reveals it. 再讲一次 after the end hides the answer again.
- `j28-chat` shows her spoken words in a right-hand bubble of the teaching chat.

## How to get to it (user POV)

- 检查作业 → 从相册选 → 开始检查 → 都对，开始批改 → 讲给我听. Speak, type in 你的回答 or use 再说一遍, 我不懂, 看答案 or 结束.

## Driving it with Playwright

- Run `QA_PORT=8896 npm run -s verify:e2e -- j28-check-talk`. J28 starts its own fake server.
- Open talks at 1280 and 390 pixels. See 备课, listen to the opening, interrupt with a typed question and finish the recap. Reload and reveal with one tap. On a fresh voice-enabled server, verify default-ON `按住说话` opens zero `/ws/check-talk` sockets, ignores short taps and slide-up cancels, and sends a real hold→release clip to `/api/talk/transcribe`. Then toggle `按住说话` OFF in `设置`, start a fresh check, interrupt an audible maths line with the injected mic, finish by voice, and check that the socket closes.

## Gotchas

- The fake provider deliberately takes a moment to prepare the first maths question. J1, J2 and J6 separately check the written fallback.
- A sound that starts and never becomes a reply ends after four seconds (`backend/src/voice/recognition.ts`). The parent's voice trial on 2026-12-29 passed after this fix.
