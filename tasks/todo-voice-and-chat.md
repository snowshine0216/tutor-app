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
  - [x] Chat call with question and history; the screenshot messages as the first tests (ANSWER)
  - [x] Every word above her grade in the opening (WORDS); the whole meaning on request or second 我不懂 (MEANING)
  - [x] Calculator and final-answer check, one retry (SAFE); failed call and 再试一次 (FAIL)
  - [x] Remove the step engine, dots and 我在这儿; prepare guard changes for the parent
  - [ ] New chats with follow-up questions; record once within the budget; replay (EVAL) — recorded with the real model on 2027-01-01, 24 of 24 talks pass
  - [x] J30, feature map, evidence, review (unit/UI done; pending coordinator verify/review)
  - [ ] Parent merges and tries it on the iPad (IPAD)
- [ ] **T191 讲给我听 answers questions freely** · needs the parent's word after T190

## Follow-ups

- [ ] **N2** Detect and gently re-ask when the model returns the exact same reply across turns.
- [ ] **N3** Serialize concurrent session events so two simultaneous requests never lose conversation history.
- [ ] **N4** Handle very long vocabulary openings (e.g. 20 words with 40-char explanations > 800 chars `/api/speak` limit) by chunking speech or keeping the opening scroll at the top.
- [ ] T189 F4: detect a mid-hold AudioContext interruption (`suspended` / `interrupted`) so a partial recording is not silently submitted as complete
- [ ] T189 F6a: handle a terminal tutor reply arriving while the child is holding 按住说话 without silently dropping her utterance
- [ ] T189 F6b: give clear feedback or queueing when a second hold is attempted during 正在识别…
- [ ] T189 review2 F1: first hold after returning from another app needs a second press
- [ ] T189 review2 F4: wording and report when the permission question is never answered
- [ ] T189 review2 F5: a page restored from the page cache shows a voice button that does nothing
- [ ] T190 real replies: a story about birds can say none are left when some are (mz1, seen in one round); a talk about counting can use wrong finger numbers
- [ ] T190 `isDontUnderstand('我都懂了没有不懂的')` counts as 不懂
- [ ] Long page: a first reading that lists "22" beside "22(1)" to "22(3)" is read a second time for nothing
- [ ] T190 review3: short disclosures still pass the reply check when written by hand ("An goes before orange.", "On the bed." when the page gives no key); none of the 57 real replies did this
- [ ] T190 review3: her question disappears from the page when an expired talk starts again (it is still answered)
- [ ] T190 grade: a reply that is only a question already asked is still sent
- [ ] T190: a whole meaning can say that the answer is a yes ("把肯定回答写出来", en8); the photo prompt should ask for the question only
- [ ] T190: the photo prompt says "Yes, I ____ 只填 do", so "Can you ...?" was read as do in 3 of 14 readings; code repairs it (R411.59), the prompt should name can too
- [ ] T190 grade: finger counting past ten is not practical (me4)
- [ ] T190 review3: a good example is refused when its number is by chance the answer
