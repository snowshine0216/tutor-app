# SPEC: remove the follow-up question and 聊一聊 (T177)

**Status: approved by the parent on 2026-12-31**, as one PR and with the loss named in section 2. The parent asked for it on 2026-12-31: remove all code and tests of the follow-up question, the flag and the 聊一聊 tab, before the other open work. It replaces [SPEC-followup-switch](SPEC-followup-switch.md) (T145).

## 1. Why

Both have been off since T145 and she does not use them. They still cost: about 23,000 lines, nearly 600 of about 5,250 tests, three browser journeys and most of a fourth, and repeated review findings (last: F159.2).

## 2. What goes

| Place | Goes |
|---|---|
| Child tabs | 聊一聊 and `/talk`. The old address opens 今天 like any unknown address |
| 拍照读题 | 读题追问 with 提问 and 语音追问, 自动模式 with its automatic listening |
| Server | `POST /api/read/ask`, `/ws/voice`, the voice relay, its persona, all its tools (`backend/src/voice/tools/`), the letter rules, the voice incident recorder |
| Switch | `TUTOR_FOLLOWUP_ENABLED` in config, both `.env` examples and README; `features.followup` in `/api/settings` |
| 设置 | The half sentence about asking for a video in 聊一聊 |
| QA | J4, J5, J18; the follow-up parts of J11, J19 and J23; the scripted voice; the follow-up parts of the `reading` and worksheet evals; mutants of removed files |

She also loses three things only 聊一聊 could do: showing the strokes of **any** character she asks for, making practice by voice, and a free chat. 检查作业 keeps 怎么写 and 怎么拼 for checked 语文 items.

## 3. What stays, unchanged

- 帮我读懂 (T151) and 讲给我听 (T149, T155), with their own microphone, speech recognition and routes.
- Reading aloud (`/api/speak`), the question list, 下一题, 上一步, 知识点, 记为生词, 记为待复习题, 开启视频讲解 and the priced video button.
- 检查作业, 练一练, 今天, 学习情况, and voice to text for the diary.
- **Old records.** No database step. 费用, 调用记录 and 学习情况 still show old chats, follow-ups and what was saved from them. Old incident files stay private in the backup rules.
- **Prompts of reading, understanding and teaching, byte for byte**, so no recording has to be made again and nothing is spent.

## 4. Rules for the removal

1. A module goes when nothing that stays uses it. A module both sides use stays (`voice/recognition`, `voice/usage`, `voice/wav`, `voice/seeduplex`, the player and the microphone). `READ_ALOUD` moves out of `persona.ts` before that file goes.
2. A test goes only when the behaviour it checks is gone. When it reaches a staying behaviour through removed code (photo links, picked choices, private photos, sheet refresh, topics), it is pointed at the staying code and keeps its guard.
3. No new feature and no tidy-up of staying code beyond what the cut needs.
4. Old specs, evidence, grades and `corrections.md` stay as history. `SPEC-followup-switch.md` gets one line that says T177 replaced it.

## 5. Acceptance

- **GONE** (unit): no tab, control, route, socket or switch is left. `/api/read/ask` and `/ws/voice` answer 404, `/api/settings` has no `followup`, and setting the old variable changes nothing.
- **KEEP** (ui): at 1280 and 390 px, a photo is read to the end with the list, reading aloud, 下一题 and 上一步; 帮我读懂 and 讲给我听 work by voice and by typing; 记为待复习题 is saved.
- **HISTORY** (unit): stored voice and follow-up records still show in 费用, 调用记录 and 学习情况.
- **SAME** (eval): the replays of `understand` and `long-page` pass with today's recordings.
- **H1** (human): the parent accepts it.
