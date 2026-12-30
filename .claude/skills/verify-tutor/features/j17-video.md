# J17 Video demos

视频小演示 is a parent setting, off by default. While it is off no video button exists anywhere and the voice tutor has
no `make_video` tool. When the parent turns it on in 设置, the priced button (`生成 5 秒小演示 · 约 ¥1.50`, 480P) appears
under each 检查作业 explanation, under a 练一练 hint and in 拍照读题. In 聊一聊 she or the parent can ask for a video and
the clip appears on screen. A clip is requested only by a tap or an explicit voice request.

Video requests from 聊一聊 require `TUTOR_FOLLOWUP_ENABLED=1`.

## Sub-features

- `j17-off` shows no video button while the toggle is off.
- `j17-toggle` saves 视频小演示 in 设置 and `/api/video/status` reports `enabled: true`.
- `j17-check` offers the button under an opened 检查作业 explanation; a tap posts the question as the topic and shows `正在制作`.
- `j17-practice` offers the button under a 练一练 hint, not before a wrong answer.
- Not driven here: `make_video` in 聊一聊 (the scripted voice has no video line; `backend/src/voice/tools/runner.test.ts` and
  `backend/src/routes/voice.test.ts` cover it) and a finished clip (the scripted transport stays PENDING).

## How to get to it (user POV)

- 家长 → 设置 → 视频小演示 (checkbox).
- 检查作业 → a red item → 讲给我听 → 生成 5 秒小演示.
- 练一练 → a wrong answer → 生成 5 秒小演示.
- 聊一聊 → "做个小视频给我看看".

## Driving it with Playwright

Preconditions:

- The fake-mode server sets `HAPPY_WAN_WORKSPACE_ID` to a fake workspace and injects `qa/e2e/fake-video.ts`, which never
  leaves the machine and keeps every task PENDING.
- Spec: `qa/e2e/journeys/j17-video.spec.ts`. Run: `npm run verify:e2e -- --grep J17`.

- **Off by default.** Check `sheet-1.png`, open 讲给我听 on the red item: no video button.
- **Turn on.** 设置 → tick 视频小演示; the PUT returns 200 and the status says enabled.
- **Check.** Check again, open 讲给我听, tap the button: one POST `/api/video` with `{ topic: '7 + 6 =' }`, status `正在制作`.
- **Practice.** 练一练 → a wrong answer → the button appears under the hint.

## Gotchas

- All journeys share one server: the spec turns the toggle off in `finally`, or J11 would see a button.
- The clip URL is never fetched, so the console stays clean.
