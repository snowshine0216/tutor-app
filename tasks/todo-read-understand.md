# T151 拍照读题 helps her understand

Spec: [SPEC-read-understand](../docs/SPEC-read-understand.md), approved by the parent on 2026-12-27. Slice 1 is the shared engine and the server. Slice 2 is the page with voice. Slice 3 is the eval and the cards.

- [ ] **T151 拍照读题 helps her understand, it does not translate**
  - Accept: OPEN no translation is on the screen or read aloud when a question opens (unit); WORDS a key word that is not in the question, or is the answer, never reaches her (unit); FLOW the six steps, the three rounds and the interruptions behave as written (unit); HOLD the whole meaning is on no part of the page, in no spoken line and in no voice instruction before step 5 (unit); CHAT a maths-in-English page and an English page run from tap to the end, by voice and by tapping, at 1280 and 390 pixels, with the switch off (ui); EVAL the 24 chats pass every code check in the replay (eval); CARDS the parent approved the three cards, and the labels are reported (human); H1 the parent and she tried it once by voice (human).
- [x] Slice 1: photo call key words and parts, word check, hold the meaning, engine, compare call, start/event/microphone routes
- [x] Slice 2: the page with voice
- [x] Slice 3: the eval and the cards
- [ ] Review, full verify, independent grade

## Follow-ups (after the merge, none blocks)

- [ ] In up to five of the 24 recorded chats, mostly 语文 and English, a middle part (“从三个偏旁里选一个”) counts as missing after a good answer, so the tutor asks up to three times before it moves on.
- [ ] In an English question the praise and the pieces mix English and Chinese (“Yes, 说的是一只猫. What does it ask us at the end?”).
- [ ] The character a 语文 question is about is sometimes a key word (“河 是什么意思？”).
- [ ] Label sheets for R-words, R-self and R-meaning: `npm run eval:rubric -- sheet --rubric R-words --batch 1 --from qa/evals/understand/replies.json`.
