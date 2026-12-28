# SPEC: 拍照读题 never judges an answer (T150)

Status: written by the coordinating agent, approved by the parent on 2026-12-28. Part of the [finish-first plan](../tasks/plan-finish-first.md).
The parent decided on 2026-12-26: 拍照读题 never checks her answer, with the switch on or off. Checking happens in 检查作业, when the page is done.

## 1. Today

With the follow-up switch off (the default since T145) she cannot ask or answer anything in 拍照读题, so nothing is judged. With the switch on, three paths still judge:

| Path | What happens |
|---|---|
| Typed question (`askLesson`) | code compares her words with the answer key: 答对啦 / 这次还不对, for English also the right answer |
| Voice: she says an answer (`directAnswerFor`, the missing-letter dialogue) | the relay speaks the verdict |
| Voice: the model calls `check_answer` | the tool returns right or wrong and the right answer |

Each verdict is also saved, so a guess while reading changes her accuracy.

## 2. The new behaviour (switch on)

| She | 拍照读题 |
|---|---|
| says or types an answer (“Yes, I am”, “5”, “p”) | “好，把它写在纸上吧。整页写完，去检查作业看看。” English page: “Okay, write it down! We'll check when the page is done.” |
| asks “这个答案对吗” or “is it grandfather?” | “先把这页写完，再去检查作业一起看，好吗？” The same in English on an English page |
| asks for the answer (“告诉我答案”, “答案是什么”) | the same reply as for “这个答案对吗” |
| asks what a word means, how to read it, what the question asks | as today |
| asks “怎么做” | as today with the switch on: one small hint that does not give the answer |
| says 下一题, or “5，下一题” | goes to the next question, with no praise and no verdict |

- The reply is the same for a right and a wrong answer. Its wording, length and speed give no sign.
- After reading a question aloud, the tutor no longer asks for her answer (today it does on English and 语文 pages).
- Nothing she says here is saved as an attempt or a mistake. 记为待复习题 and the explain taps (T146) stay.
- In automatic mode, after her answer the tutor adds “要看下一题吗？” when there is one. 好 moves on.
- The voice model no longer has `check_answer`, and gets neither the answer nor the key in any instruction or tool result of a reading session.
  `next_question`, `get_method` and `make_video` stay.
- 聊一聊, 出题练习 and 检查作业 keep judging as today.

## 3. How

- One place decides: a rule at the top of the reading turn, for typing and for voice, before anything is compared with the key.
  It only tells an answer from a question. It never looks at whether the answer is right.
- **The judging code is disconnected, not deleted** (the parent's decision). The checker and the missing-letter dialogue keep their unit tests and guards, but no reading route calls them. A
  test fails if a reading session can reach them again. Deleting them is a later PR after a live try, and that PR needs the parent for its guard list.
- Tests that go through the page or a route and expect a verdict change to the new behaviour. Where such a test carries a correction guard, the entry goes in `qa/src/guards/changes.ts`,
  and the parent gets the list before the PR.

## 4. Acceptance

| Id | Yes if | Proof |
|---|---|---|
| TYPED | a right and a wrong typed answer get the same kind of reply, with no verdict and no right answer | unit |
| VOICE | the same for a spoken answer, a missing letter and “5，下一题”; `check_answer` is not offered and a call to it returns no verdict | unit |
| KEY | no voice instruction, tool result or reply of a reading session holds the answer key | unit |
| SAVE | nothing she says in 拍照读题 is saved as an attempt or a mistake | unit |
| HELP | word, reading, meaning and method questions get the same help as before | unit |
| PAGE | J11 with the switch on: an answer, “这个答案对吗” and 下一题 at 1280 and 390 px, by voice and typing | ui |
| REPLAY | the free scripted reading replay passes with the neutral replies and unchanged help | eval |
| GUARDS | every changed correction guard is listed and the parent agreed | human |

## 5. Not in this task

The new way to read a question (T151), deleting the old checker, and any live model call. How well the voice model keeps to the new instruction is **not proven** without a voice trial.

## 6. Decided by the parent (2026-12-28)

1. The wording in section 2 is right.
2. After her answer the tutor sends her on with no sign that it is wrong. That is what “never” means here.
