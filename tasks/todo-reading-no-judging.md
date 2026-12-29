# T150 拍照读题 never judges an answer

Spec: [SPEC-reading-no-judging](../docs/SPEC-reading-no-judging.md), approved by the parent on 2026-12-28. Criteria: `tasks/acceptance.yaml` T150.

- [ ] **T150 拍照读题 never judges an answer**
  - Accept: TYPED Right and wrong typed answers get the same reply, with no verdict or key (unit); VOICE Spoken answers and missing letters get neutral replies, an answer plus 下一题 advances, and unsolicited checking returns no verdict (unit); KEY Reading voice instructions, tool results and replies carry no answer key (unit); SAVE Answers and help requests in reading do not write attempts or mistakes (unit); HELP Word, reading, meaning and method questions retain their help, except the known limit in section 6 of the spec (unit); PAGE With follow-up on, J11 exercises an answer, 这个答案对吗 and 下一题 in voice and typing at 1280 and 390 px (ui); REPLAY The free scripted reading replay passes with neutral replies to answers and unchanged help (eval); GUARDS Every changed correction guard is listed and the parent agreed (human)
- [x] One rule tells an answer from a question, for typing and voice, without looking at the key
- [x] The old checker and the missing-letter dialogue stay behind an explicit option that no route passes
- [x] The voice tutor gets no key and no `check_answer`; nothing she says is saved
- [x] J11 typed and spoken at 1280 and 390 px, feature map
- [ ] Review, full verify, independent grade
- [ ] Only if the switch is to be turned on: read section 6 of the spec, make a voice trial with the live model, then delete the old checker (its guards need the parent)

No follow-ups. On 2026-12-29 the parent accepted the open findings as known limits: section 6, items 5 and 6 of the spec.
