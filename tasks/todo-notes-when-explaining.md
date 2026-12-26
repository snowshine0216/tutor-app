# T128 Knowledge notes only when Tutor explains

Spec: `docs/SPEC-notes-when-explaining.md`. Criteria: `tasks/acceptance.yaml` T128. The parent accepted the plan on 2026-12-25.

- [ ] **T128 Reading a photo gets no notes; explaining a question gets only its own**
  - Accept: READ a photo reading, the opening of a live chat, a new photo and a change of question carry no note and make no pick call (unit); ASK a typed follow-up gets the notes of its question when it explains, and none when it does not (unit); VOICE a wrong answer and `get_method` return at most two notes of that question and no other (unit); ONCE a question is picked once per lesson or chat (unit); SAFE a slow, failed or impossible pick never blocks or fails her answer (unit); J11 on 拍照读题 the photo prompt has no note and 怎么做 has the right one (ui); REPLAY the reading, grading, practice and retrieval replays stay clean (eval); H1 the parent accepted the plan, with a live try as the open task below (human).
- [x] Photo and typed follow-up
- [x] Live voice: 拍照读题 and 说话
- [x] Journey, feature files, feature map
- [x] The parent commits the guard changes for R241.1 and R251.2
- [ ] Review, full verify, independent grade, PR
- [ ] After the merge: the parent asks 怎么做 by voice on a real page and checks in 调用记录 that one `note-pick` was made
- [ ] Follow-up: on a Chinese maths photo a typed request such as 帮帮我, 怎么填 or 用加法还是减法 gets only the scripted meaning of the question; only 怎么做 and similar words get a real explanation (as before T128)
- [ ] Follow-up (small): full-width ＋ ＝ on a sheet do not match the spoken question (costs one more pick); after stop, another question and stop again the tutor stays silent until she speaks
