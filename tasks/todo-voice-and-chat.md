# Tasks: hold to talk that works, and a tutor that answers (T189 to T191)

Spec: [SPEC-voice-and-chat.md](../docs/SPEC-voice-and-chat.md). Criteria are in its section 7. Each box starts with a failing test.

- [ ] **T189 Hold to talk like WeChat**
  - [x] Hold time counts from the press; own words for opening, no permission and no sound (HOLD)
  - [x] One microphone per talk, opened by the start tap; closed on end, hide and leave (QUIET)
  - [x] Browser test with audio asleep on a finger's press, red on `ccc50cdb` (SLEEP)
  - [x] Panel, waves, cancel, countdown, "…" bubble, hold while the tutor talks or thinks (PANEL)
  - [ ] Log line for a failed recording; J28, J30, feature map, evidence, review
  - [ ] Parent merges and tries it on the iPad (IPAD, voice part)
- [ ] **T190 帮我读懂 answers every message**
  - [ ] Chat call with question and history; the screenshot messages as the first tests (ANSWER)
  - [ ] Every word above her grade in the opening (WORDS); the whole meaning on request or second 我不懂 (MEANING)
  - [ ] Calculator and final-answer check, one retry (SAFE); failed call and 再试一次 (FAIL)
  - [ ] Remove the step engine, dots and 我在这儿; prepare guard changes for the parent
  - [ ] New chats with follow-up questions; record once within the budget; replay (EVAL)
  - [ ] J30, feature map, evidence, review
  - [ ] Parent merges and tries it on the iPad (IPAD)
- [ ] **T191 讲给我听 answers questions freely** · needs the parent's word after T190

## Follow-ups
- [ ] T189 F4: detect a mid-hold AudioContext interruption (`suspended` / `interrupted`) so a partial recording is not silently submitted as complete
- [ ] T189 F6a: handle a terminal tutor reply arriving while the child is holding 按住说话 without silently dropping her utterance
- [ ] T189 F6b: give clear feedback or queueing when a second hold is attempted during 正在识别…
- [ ] T189 review2 F1: first hold after returning from another app needs a second press
- [ ] T189 review2 F4: wording and report when the permission question is never answered
- [ ] T189 review2 F5: a page restored from the page cache shows a voice button that does nothing
