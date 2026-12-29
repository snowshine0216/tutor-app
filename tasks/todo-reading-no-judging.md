# T150 拍照读题 never judges an answer

Spec: [SPEC-reading-no-judging](../docs/SPEC-reading-no-judging.md), approved by the parent on 2026-12-28. Criteria: `tasks/acceptance.yaml` T150.

- [ ] **T150 拍照读题 never judges an answer**
  - Accept: TYPED Right and wrong typed answers get the same reply, with no verdict or key (unit); VOICE Spoken answers and missing letters get neutral replies, an answer plus 下一题 advances, and unsolicited checking returns no verdict (unit); KEY Reading voice instructions, tool results and replies carry no answer key (unit); SAVE Answers and help requests in reading do not write attempts or mistakes (unit); HELP Word, reading, meaning and method questions retain their help, except the known limit in section 6 of the spec (unit); PAGE With follow-up on, J11 exercises an answer, 这个答案对吗 and 下一题 in voice and typing at 1280 and 390 px (ui); REPLAY The free scripted reading replay passes with neutral replies to answers and unchanged help (eval); GUARDS Every changed correction guard is listed and the parent agreed (human)
- [x] One rule tells an answer from a question, for typing and voice, without looking at the key
- [x] The old checker and the missing-letter dialogue stay behind an explicit option that no route passes
- [x] The voice tutor gets no key and no `check_answer`; nothing she says is saved
- [x] J11 typed and spoken at 1280 and 390 px, feature map
- [ ] Review, full verify, independent grade
- [ ] Later: a voice trial with the live model, then delete the old checker (its guards need the parent)

Follow-ups, fixed after the finish-first tasks (the parent's decision, 2026-12-29: no more fixes in T150):

- [ ] An out-of-date question number (`n=99`) with 下一题 gives question 2 of a two-question page; the existing fallback picks question 1
- [ ] `next_question` called by the voice model right after an answer, before 好, moves on in the tool code (the relay stops it in the app)
- [ ] 再说一次 and 没听清 reach the voice model instead of the ready-made repeat
- [ ] A test for the invitation 要看下一题吗 after a typed answer in automatic mode
- [ ] A voice trial with the live model
- [ ] 下一题吧, 下一道题 and "next question" get the “write it down” line and do not move on; the exact 下一题 works
- [ ] "check my answer", 5对吧 and 答案 get the “write it down” line instead of “check it later”
- [ ] On English and 语文 pages a guess with a question mark (“p?”) or "what is the correct answer" reaches the model. It has no key and is told not to judge, but no code checks its reply
- [ ] Unit tests for the state of the reading session (invitation, consent, repeated transcript): 14 of 30 faults put in by the review survived the unit tests
