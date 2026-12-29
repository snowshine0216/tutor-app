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
| asks what a word means, how to read it, what the question asks | as today, except the known limit in section 6 |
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
| HELP | word, reading, meaning and method questions get the same help as before, except the known limit in section 6 | unit |
| PAGE | J11 with the switch on: an answer, “这个答案对吗” and 下一题 at 1280 and 390 px, by voice and typing | ui |
| REPLAY | the free scripted reading replay passes with the neutral replies and unchanged help | eval |
| GUARDS | every changed correction guard is listed and the parent agreed | human |

## 5. Not in this task

The new way to read a question (T151), deleting the old checker, and any live model call. How well the voice model keeps to the new instruction is **not proven** without a voice trial.

## 6. Decided by the parent (2026-12-28)

1. The wording in section 2 is right.
2. After her answer the tutor sends her on with no sign that it is wrong. That is what “never” means here.

Decided on 2026-12-29:

3. The list of correction guards in section 7 is agreed.
4. **Last round.** T150 merges without further fixes. The table in section 2 and the committed tests decide the criteria. Any other problem a review finds does not
   fail a criterion of T150: the review reports it with exact steps, and it is written down in item 6.
5. **Known limit, accepted and not a follow-up.** The code recognises requests for help by their wording. A request it does not recognise is taken as an answer
   and gets the “write it down” line, where the model helped before. Examples: 这题要做什么, 这题要我做什么, 用中文说, tell me in Chinese, 再来一遍, 慢一点, 有哪些选项.
   A review found 18 such wordings among 58 everyday ones. No answer is shown, and nothing is judged or saved. This only happens with the follow-up switch on.
   In automatic mode the line also asks 要看下一题吗, so a 好 after it moves her on.
   The parent's reason: the switch is unlikely to be turned on, and if it is, new features will replace this talk.
6. **Other known limits, accepted for the same reason and not planned for fixing.** Read this list before turning the switch on.
   - An out-of-date question number (`n=99`) with 下一题 gives question 2 of a two-question page; the older fallback picks question 1.
   - `next_question` called by the voice model right after an answer, before 好, moves on in the tool code. The relay stops it in the app.
   - 再说一次 and 没听清 reach the voice model instead of the ready-made repeat.
   - 下一题吧, 下一道题 and "next question" get the “write it down” line and do not move on. The exact 下一题 works.
   - "check my answer", 5对吧 and 答案 get the “write it down” line instead of “check it later”.
   - On English and 语文 pages a guess with a question mark (“p?”) or "what is the correct answer" reaches the model. It has no key and is told not to judge,
     but no code checks its reply.
   - Not tested: that the `next_question` result never holds the answer key (the code is right today), and the invitation 要看下一题吗 after a typed answer.
     14 of 30 faults put in by the review survived the unit tests, in the session state, page behaviour, reply text and voice instructions.
   - No voice trial with the live model was made.

## 7. Correction guards this task touches

No guard is removed, renumbered or renamed, and `qa/src/guards/changes.ts` is unchanged. 287 guarded tests reach the old checker by the explicit `judgeAnswers` option, because the app no longer does, or share a file or helper with one that does.
The parent agreed to 237 on 2026-12-29. A review then found 50 more in the report of `npm run verify:checks`: they keep their expectations and only a helper or a fixture changed.

**Same expectations, new set-up (284).** They build the old checker directly (some through `reading-judging-fixture.ts`) instead of opening a reading page:

R70.5; R73.1, .3, .4; R75.3; R76.5; R77.2; R89.1, .3; R91.2; R93.1; R124.2; R125.2; R126.1, .3; R130.1, .2, .3; R133.2; R134.2; R135.2; R136.2;
R137.1, .2, .3, .4, .5; R138.8, .9; R148.1, .2; R149.2; R150.1; R226.1; R233.5, .6, .7, .8, .9, .10, .11, .12, .13, .14, .15, .16, .17, .18, .19, .20,
.21, .24, .25, .26, .27, .28, .29, .30, .31, .32, .33, .34, .35, .36, .37, .38, .39, .40, .41, .42, .43, .44, .45, .46, .47, .48, .49, .50, .51, .52,
.53, .54, .55, .56, .57, .58, .59, .60, .61, .62, .63, .64, .65, .66, .67, .68, .69, .70, .71, .72, .73, .74, .75, .76, .77, .78, .79, .80, .81, .82,
.83, .84, .85, .86, .87, .88, .89, .90, .91, .92, .93, .94, .95, .96, .97, .98, .99, .100, .101, .102, .103, .104, .105, .106, .107, .108, .109, .110,
.111, .112, .113, .114, .115, .116, .117, .118, .119, .120, .121, .122, .123, .124, .125, .126, .127, .128, .129, .130, .131, .132, .133, .134, .135,
.142, .144, .145, .146, .149, .150, .151, .152, .153, .154, .155, .156, .157, .158, .159, .161, .162, .163, .164, .165, .166, .167, .168, .169, .170,
.171, .172, .173, .174, .175, .176, .177, .180, .181, .182, .183, .184, .185, .186, .187, .188, .189, .190, .191, .192, .193; R271.5, .6, .7, .8, .9;
R272.2, .4; R273.1, .2, .3; R274.1, .2; R310.18, .19, .20, .21, .22; R320.9; R321.19, .20, .21, .22, .23, .24, .25, .26, .27, .28; R323.2, .3, .4, .5,
.6, .11, .12, .13, .14, .15, .16; R330.14, .20, .23, .24, .27, .31, .34, .38, .42, .43, .44, .45, .46, .47, .48, .49, .56, .57, .61, .71, .86;
R331.10, .18, .19, .20; R332.5, .6, .7, .10; R340.1, .3; R341.4, .14, .17, .20, .21

**One expectation written differently (3).**

| Guard | Before | Now |
|---|---|---|
| R186.5 | the page's help request returns 200 and records the missing figure | the old recorder is called directly; the figure is still recorded as missing |
| R320.85 | the page's wrong answer returns 200 and links the photo | the old checker is called directly; the photo is still linked |
| R341.7 | two slow requests keep their order | the same, with “?” added to the words, because without it they are now answers |

What the app itself does now is covered by the new guards R373.1 to R373.12.
