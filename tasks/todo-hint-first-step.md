# T156 A hint starts at the first step, and the T129 gaps

Spec: [SPEC-rubrics §7](../docs/SPEC-rubrics.md#7-t156-the-first-step-and-the-t129-gaps). Plan: [finish first](plan-finish-first.md). Criteria: `tasks/acceptance.yaml` T156.

- [ ] **T156 A hint starts at the first step, and the T129 gaps**
  - Accept: START The card G-start loads with the wording above, shares used hints with G-leak and cannot be labelled before approval (unit); BATCH Both batch 1 sheets are committed as labelled, load, and give 17 of 20 and 0 of 3 (unit); HINT Both maths prompts carry the shared first-step rule, and the 语文 and English prompts are unchanged (unit); KEEP The leak filter removes every hint that the filter before this task removed because it states the answer, and every form listed in point 4, and keeps the good hints listed there; other wordings are covered by the prompt and the G-leak labels, and one a review finds is a follow-up (parent, 2026-12-29) (unit); PIN Hand-edited wording with a matching fingerprint is refused by the pinned fingerprints (unit); PAIR Rows removed from or repeated in both sheets, and an edited card copy, are refused, and a sheet without a count still loads (unit); FAULT Each listed fault makes a test fail (unit); REPLAY The free practice replay gives the same result as before (eval); H1 The parent agreed to the scope (human)
- [x] Batch 1 of G-leak committed as both readers filled it in, with the result in `docs/qa/rubrics.md`
- [x] New card G-start, sharing the recorded hints and their "already used" list with G-leak
- [x] The hint rule in the explain and practice prompts (maths only)
- [x] T129 gaps: weak test, pinned wording, matching edits, card copy, uncaught faults, small items
- [x] Docs and `tasks/todo-rubrics.md` updated
- [ ] Review, full verify, independent grade

Later, each with its own go-ahead:

- [x] The parent approved the wording of G-start on 2026-12-27
- [ ] Both readers label G-start batch 1
- [ ] More questions for E-method: they come from the T148 recording

Follow-ups, fixed after the finish-first tasks (the parent's decision, 2026-12-29: no more fixes in T156):

- [ ] Good hints the filter still removes: 飞走了N只，要用加法还是减法？; 画N个圈，划掉N个，数一数。; 送走的是一部分，要用加法还是减法？; 4 里面有 2 和几？; Count from 5 up to 10.
- [ ] `“十七”就是答案。` stays for `十七写作（ ）` (as before T156)
- [ ] `减 2 就 对 了` with spaces inside the words
- [ ] Tests for `count up to` and `begin with` in the operand list
- [ ] An instruction such as 再加 2 个 when the question shows 2 in another role
