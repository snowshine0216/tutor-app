# Plan: finish the worksheet first, then teach step by step (T145 to T156)

The parent asked for this on 2026-12-26 and agreed to the split and to all four open questions on 2026-12-27.
One task, one spec, one PR. Each PR keeps the feature map in step with the app and cleans up its branch and worktree after the merge.

| Order | Task | What changes |
|---|---|---|
| 1 | T156 | Rubrics: a hint must start at the first step she needs. Closes the T129 gaps. [Spec](../docs/SPEC-rubrics.md#7-t156-the-first-step-and-the-t129-gaps) |
| 2 | T145 | One switch, off by default, hides follow-up questions in 拍照读题 and the 聊一聊 tab |
| 3 | T150 | 拍照读题 never judges an answer. Checking belongs to 检查作业 |
| 4 | T146 | A tap on an explain button in 拍照读题 is recorded and counted, apart from mistakes |
| 5 | T147 | The learner's profile moves to 设置. A grade picks a pack: skills, methods, number rules |
| 6 | T148 | Eval: question, her wrong answer, the note found, the explanation, its quality |
| 7 | T149 | 检查 teaches in a talk: one step, a question, wait. She can interrupt. With its own eval |
| 8 | T151 | 看整句意思 becomes a short chat: key words, "can you read it now?", then the whole meaning |
| 9 | T152 | Grade 2 pack. Later, before she starts Grade 2 |

T156 was first called T144. Another change on `main` took that number, so the parent agreed to the new one on 2026-12-27.

## Decisions by the parent

- Follow-up off hides 聊一聊 completely. The talk in 检查 still works, because a tap starts it.
- Explain taps are counted apart from mistakes and never change accuracy.
- 拍照读题 never checks her answer, with the switch on or off. "这个答案对吗" gets: finish the page, then check it in 检查作业.
- 检查 hides the right answer until the talk ends or someone taps 看答案.
- In the 看整句意思 chat, "怎么做" is not answered while the switch is off: it explains the meaning and tells her to try first.
- The judging code is disconnected first and deleted later, after a live try.
- T152 waits. T131 is paused.
- T148 may spend up to ¥2 on one live recording. No other spend is approved.

Added on 2026-12-27:

- T149 is the most important task. It stops at its spec until the parent approves it. The teaching talk includes finding and using the knowledge note.
- An agent may merge a PR of T145 to T153 or T156 (first called T144) when the full verify passed on that commit, an independent reviewer marked every criterion MET, the GitHub checks are green, and
  `merge:safe` objects only to size, `qa/` files or the parent's sign-off. A PR that changes `qa/src/guards/changes.ts` still needs the parent.
- Neon (agy) reviews and grades. Helium (agy) implements. When agy or Codex reaches its limit, the coordinating agent writes the code and Neon still grades it.
- When the reviewer's grade is the only commit above the verified candidate, the stale report / not proven message from `merge:safe` does not block a merge under the rule above.
- An agent may merge T153 once its checks are green.
- T153 (new): checks in proportion to the change. Work out the blast radius first; a minor change runs the related checks and needs no reviewer.
- T155 (new): the page and the voice of the teaching talk, after T149's cards are approved. T154 (new): a stricter G-start card from the first labels.
