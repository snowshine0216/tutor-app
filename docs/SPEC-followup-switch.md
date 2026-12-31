> Replaced by T177 (the follow-up question and 聊一聊 were removed).

# SPEC: one switch for follow-up questions (T145)

Part of [finish the worksheet first](../tasks/plan-finish-first.md). The parent agreed on 2026-12-27.

**Why.** She should finish the whole sheet first and then have it checked. A chat box beside every question invites her to ask instead of try.

## 1. The switch

- `TUTOR_FOLLOWUP_ENABLED` in `.env`. On only for `1` or `true` (any case, spaces ignored). Anything else, or nothing, is off. **Off is the default.**
- `.env.example` has it commented out with one line on what it does. It is read at start, like `FIGURES_ENABLED`.
- `/api/settings` tells the pages: `features: { figures, followup }`.

## 2. Off

| Place | Off |
|---|---|
| Tabs | No 聊一聊. Opening `/talk` by its address goes to 检查作业 |
| 拍照读题 | No question box, no 提问, no 语音追问, no 自动模式. A saved auto-mode choice is ignored but kept for when the switch is on again |
| 拍照读题, unchanged | Photo, reading aloud, knowledge points, 看整句意思, 听讲解, 下一题, 记为待复习题, 记为生词, 开启视频讲解 |
| 拍照读题, the tip | It says `想复习的题可以记到「学习情况」。` instead of promising that wrong answers are recorded by themselves |
| 设置 | The video text does not mention 聊一聊 |
| 生成 5 秒小演示 | While it waits it says 我们可以先接着学, not 接着聊 |
| `POST /api/read/ask` | 403 `{ code: "followup_off" }`, before any lookup or model call. Nothing is recorded |
| `/ws/voice` | An error `{ type: "error", code: "followup_off", message: "先把作业写完，再来检查吧。" }`, then closed, before a voice session or any paid call starts |

- A page left open from before the switch shows that message, not a connection error.
- While the page does not know yet, or when settings cannot be read, it behaves as off. It never flashes the tab and takes it away. An open `/talk`
  waits for the answer before it leaves, so a reload with the switch on stays on 聊一聊.
- The answer is one value from the tutor context, not a second request in each component.
- Read-aloud (`/api/speak`) and every other route work as before.
- T149 and T151 will open voice for a teaching talk while this is off. The check is therefore a small function of "what kind of session is this", with
  today's two kinds (聊一聊 and 拍照读题) both refused. Do not add new kinds now.

## 3. On

Everything is exactly as before: no changed text, request, tool, prompt or test expectation.

## 4. Feature map and journeys

- The shared QA server starts with the switch on, so J4, J5, J11 and J18 keep proving the full feature.
- New **J19 finish first** (`qa/e2e/journeys/j19-finish-first.spec.ts`, `features/j19-finish-first.md`, README entry) runs on its own server with the switch
  unset: tabs, `/talk` by address, a photo read to the end with 下一题, 看整句意思 and 听讲解 working, no follow-up controls, no `/api/read/ask` and no `/ws/voice`
  request, at 1280 and 390 pixels. It ends with no console errors.
- `features/` files that name 聊一聊 or 语音追问 say that they need the switch on. The root README says how to turn it on.

## 5. After the merge

The family server has no such line in its `.env`, so 聊一聊 disappears there on the next deploy. That is the wish. To bring it back: add
`TUTOR_FOLLOWUP_ENABLED=1` and restart.

## 6. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| FLAG | only `1` or `true` turns it on, and `/api/settings` reports it | unit |
| SERVER | off, `/api/read/ask` and both kinds of voice session are refused with `followup_off`, and nothing is recorded, called or spent | unit |
| PAGE | off or unknown, there is no 聊一聊 tab, question box, 语音追问 or 自动模式, and a saved auto mode starts nothing | unit |
| ON | on, all earlier tests and journeys pass unchanged | unit |
| OFF | J19 passes at both sizes | ui |
| REPLAY | the free reading replay gives the same result as before | eval |
| H1 | the parent agreed to the switch, its default and what it hides | human |
