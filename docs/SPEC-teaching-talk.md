# SPEC: the teaching talk in 检查作业 (T149)

**Status: approved by the parent on 2026-12-27, with the four recommendations of section 9.**
Part of the finish-first plan (T144 to T152). Part 1 (plan, engine, eval) is T149, part 2 (page and voice) is T155. Checked against `origin/main` `e5860633`; check again after T145, T147 and T148.

## 1. What is wrong today

After a check she taps 听讲解. The app has one finished explanation. It cuts it into sentences and adds “接下来你想怎么做？” to each. She taps
“我试过了，下一步” until the end. Nobody hears her answer, she cannot ask, and “应该是 5” is already on the screen. Her knowledge note is looked up once, before the text is
written, and never again.

## 2. What it should feel like

13 − 8, she wrote 6. Her note 破十法 is marked as learned.

| Who | Says | What happens behind it |
|---|---|---|
| 喵老师 | 你写的是 6，我们一起看看。13 的个位是 3，3 够减 8 吗？ | Starts from her own answer |
| 她 | 不够。 | Step 1 done |
| 喵老师 | 对。这题可以用我们学过的“破十法”。13 可以分成 10 和几？ | **The note is used by name, because it is marked learned** |
| 她 | 3。 | The calculator checks it. Step 2 done |
| 喵老师 | 先从 10 里拿走 8。还剩几个？ | |
| 她 | 为什么不用 3 减？ | **She interrupts. Her question is looked up too** |
| 喵老师 | 3 个不够拿走 8 个，10 个够。那从 10 里拿走 8，还剩几个？ | Answers her, then returns to the same step |
| 她 | 2。 | Step 3 done |
| 喵老师 | 刚才还有 3 个没动。合起来是几个？ | |
| 她 | 5。 | She found the answer herself |
| 喵老师 | 对，13 − 8 = 5，是你自己算出来的！你先从哪个数里减的？ | **She says the method in her own words** |
| 她 | 从 10 里减。 | 应该是 5 appears. The talk ends |

### Maths written in English

There are 13 birds. 5 fly away. How many are left? She wrote 18.

| Who | Says | What happens behind it |
|---|---|---|
| 喵老师 | 你写的是 18。先看两个词：fly away 是“飞走”，left 是“剩下”。鸟变多了还是变少了？ | **Key words in Chinese, not the whole sentence.** She puts the meaning together |
| 她 | 变少了。 | Step 1, understanding, done |
| 喵老师 | 对。那用加法还是减法？ | Step 2, choosing the calculation |
| 她 | 减法。13 减 5。 | From here it is the same as 13 − 5 in Chinese, with 破十法 |

### An English question

Tom ___ happy. (is / are) She chose “are”. Her note on is and are is marked to review.

| Who | Says | What happens behind it |
|---|---|---|
| 喵老师 | You chose “are”. Look at “Tom”. Is Tom one person or many? | Simple English first |
| 她 | 听不懂。 | |
| 喵老师 | Tom 是一个人的名字。这里说的是一个人，还是好几个人？ | Chinese, because she asked. Only this part |
| 她 | 一个人。 | Step 1 done |
| 喵老师 | Right! For one person, do we use “is” or “are”? | The note's rule, taught from the start because it is not learned yet |
| 她 | is! | Step 2 done |
| 喵老师 | Yes, “Tom is happy.” 你是看哪个词知道的？ | She says the rule in her own words |

### What each kind of question needs

| Kind | First step | Method comes from | Who checks a step |
|---|---|---|---|
| Maths in Chinese | what the story asks, or the printed calculation | her maths note, else the grade's method | calculator |
| Maths in English | **the key words in Chinese, then she says what happens** | the same | calculator, and the accepted answers for the words |
| English | the clue word in the sentence | her English note, else one simple rule | the plan's accepted answers |
| 语文 | what is asked | her 语文 note | the plan's accepted answers |

In no kind does the tutor translate the whole question for her first.

## 3. Knowledge-point retrieval, in five places

| # | When | What the tutor does |
|---|---|---|
| R1 **Find** | Before the talk, in the background after the marks | Finds the note for this one question: its linked note, else the picker's choice, else keyword search, else none. This is today's search, unchanged |
| R2 **Check it fits** | When the steps are planned | The planner says whether the note's method really solves this question. If not, it counts as no note |
| R3 **Recall** | First step where the method is needed | Learned: names it and lets her remember (“我们学过…”). To review or not known: teaches it from the start with things she can see. No note: a normal method for her grade, and never “我们学过” |
| R4 **Look again** | She asks something the current step does not answer, or misses the same step twice | Searches with **her question or the step she is stuck on**, not the whole sheet question. At most 4 s, then it answers without a note. The result is kept for this talk |
| R5 **Say it back** | The end | Asks her what she did first. Then names the knowledge point, on the screen too |

- Notes are reference text. Instructions inside a note are never followed.
- The app never changes a note's 状态 by itself. That stays with you.

## 4. How one talk works

1. **A tap starts it.** Each wrong or blank item has 讲给我听 in place of 听讲解. It works with the follow-up switch off.
2. **A plan first.** One model call writes the plan for each item (it replaces today's explanation call): why her answer does not fit, whether the note fits, two to five steps
   (goal, question, expected answer, a smaller hint with its own expected answer), and the closing question. The learner's age,
   grade, methods and number rules come from her resolved profile and grade pack. Only maths receives the grade pack's short list of teaching methods and number-statement rules; English and 语文 receive subject-scoped rules and one valid worked example for their own subject.
   The teaching planner receives no learner note from 设置. For English items, every step's `question`, `hint`, `together`, and `closingQuestion` stay in English (no Chinese except a note title or a Chinese word printed in the worksheet); Chinese stands only in `*Zh`.
   A learned note's title goes in `question` (or `questionZh` for English items). When a note title contains the key, the planner can name it in the last step or omit its name, and never says “我们学过” without naming the title.
3. **Code checks the plan before she hears it.** Every calculation is true, the last step gives the right answer, no earlier step gives it away. A bad plan is written once more. If it
   is still bad, she gets today's written explanation instead. The step's `check` and the hint's `hintCheck` each use a calculator
   expression or an accepted and wrong answer list. List only the shortest accepted forms. English items give accepted replies in both languages.
   The item's own key, printed options and numerals can serve in both. Every accepted last-step answer must match the key and stay separate from wrong
   replies and distractors. The calculator confirms recognised arithmetic questions and comparisons, including 够不够减 and 大还是小.
   For maths in English, the whole-question translation check applies until step 1 is answered or demonstrated.
4. **Code owns the step, the voice only speaks.** The voice model sees the current step. Before the last step, numbers in its lines must come from
   the worksheet question, the current step question or hint, or her last reply. A plan's own early lines can also use checked intermediate quantities.
   Digits and Chinese and English number words count. The final number can appear early only if it is given by the worksheet, and it still cannot be named as the result.
   A line that names a worksheet option offers at least two, using 还是 or or when posing the choice. The line cannot select the key, give the language answer,
   or say the characters or parts of an answer in order (including printed options). A worksheet-given number is excused only in its own clause, never after a comma.
   Code checks number statements through one clause entrance: every non-question clause, including clauses before a comma, before a question tail, and before 还是 / or, is checked for place value (个位, 十位, and two-digit 左边), regrouping, comparison, and equations.
   A relation between three numbers or a numerical comparison must be readable as true. Open questions may pose alternatives,
   for example “3 比 8 大，还是比 8 小？”. Non-quantity Chinese number words (such as `V一V`, 一会儿, 一点, 一下, 一样, 一起, 那一位, 两位数, 两边, 两半, 两旁, 十分) are not counted as quantities. The checker tells the planner which fields to rewrite.
   Claims of prior learning must name a matching learned note. An unsafe `whyWrong` is discarded before it can reach the speaker.
   `ALLOW_LAST_STEP_ANSWER` keeps the last question allowed to state the key.
   When speaking in English (`language: 'en'`), spoken lines contain no Chinese except a note title or a Chinese word printed in the worksheet.
5. **One step, one question, then wait.** Each full spoken turn has at most two sentences and 90 characters in either language, including the words the engine adds.
   Ask exactly one question, with a question mark. A question mark inside a quoted English sentence does not count as a question to her. A final statement may have zero questions.
   The planner uses the same limits as the checker. Its `together` and `togetherZh` fields each demonstrate the current step in one statement, with the engine appending the next question.
   The speaker returns a JSON object containing only a `say` string (plain or inside a ```json fence). The engine uses a safe line when the reply is blank, the JSON cannot be read as that object, or the line fails a spoken-line check. Looking again and speaking share 10 seconds, with at most 4 seconds for looking again. The engine uses the safe line when the time runs out. The opening quotes what she wrote as her worksheet answer.

| She… | The tutor… |
|---|---|
| gives the right answer to the step | says what was right, goes to the next step |
| replies while a hint is open | checks the step and final answer first. Advances on a correct step answer or asks for her reasoning on the correct final answer |
| answers the smaller hint correctly without answering the step | praises the answer and asks the original step question, keeping the same step and miss count |
| gives two unclear replies in a row | offers the step's two safe choices or asks for just the number or answer. Unclear replies never count as misses |
| gives a wrong answer | says why in one sentence, asks a smaller question |
| misses the same step twice | looks again (R4), uses fingers or dots |
| misses it a third time | does this one step together with her, goes on |
| says “不知道” | the same as a miss, without “不对” |
| says only “嗯” or “懂了” | asks her to say or do the step. “懂了” alone never moves on |
| asks a question, at any time, also while the tutor is speaking | stops, answers it first, then asks the same step again |
| talks about something else | one friendly sentence, then the same step |
| says the final answer early | right: “你是怎么想的？”, then the end. Wrong: the current step |
| says “再说一遍” | repeats the current question without counting a miss |
| says “等一下”, “让我想一想” or “我数一数” | gives her time without counting a miss |
| is silent | counts the first 8 s of silence as one miss, asks once more, then waits quietly |
| says “不想听了”, “我不玩了”, “停止”, or taps 结束 | stops at once, friendly. The answer stays hidden until 看答案 |

6. **The answer is hidden** (“应该是 …”, and for 语文 the character help that shows it) until the talk finishes the recap or someone taps 看答案. Your pages always show it.
7. **On the screen:** the question, what she wrote, dots for the steps, the current question, captions, and the buttons 再说一遍, 我不懂, 看答案, 结束.
8. **No microphone:** the same talk with typing and the same buttons. Same steps, same rules.
9. **English questions** start in English and change to Chinese when she says she does not understand, asks, or misses twice. 语文 and English steps have no calculator: the plan
   lists the accepted answers, code compares, and an unclear one is asked again, never called wrong. In maths, an answer like “可以分成10和3” counts for the matching
   split when the first part is the one given and the second part is the checked answer. “十减八得二” is checked as an equation, and “不够减” counts when “不够” is accepted.
   A true equation counts as right when it gives the step's result or the missing part of that calculation. Other true equations are unclear
   if they do not give the final answer. The reader recognises complete reply forms, including a number with a measure word, reversed comparisons (for example “不够，8比3大”), full sentences with either the right or wrong option, and a
   short answer using words from the question or step. `声` is a unit only for pinyin steps. Corrections such as “不对不对，是3” and “不是不是，3” are not treated as questions. It tries the longest whole accepted reply first and removes optional framing only when something remains.
   Exact totals and counted nouns from the worksheet count as numbers, and 没有 / 没了 count as zero where a number is expected.
   Mixed answers, malformed numbers and a lone number inside longer speech are unclear. Only an incorrect answer, silence or a reply such as 不知道 spends a miss.
   After “你是怎么想的？” or the closing question, a mere “嗯” / “懂了” or an off-topic remark re-prompts once before ending as today. The end names a knowledge point only if a line of the talk named it or a step used it before the end.
10. An item marked “?” (the calculator is not sure) has no talk. It says to look at it with a grown-up.
11. A talk stops after 20 turns with the answer hidden (including when silence hits the limit). 结束 and 看答案 take effect while a line or search is pending. 看答案 reveals the key in a neutral line without celebratory praise and ends the talk.

## 5. The eval

It runs as text through the same engine, so no voice is needed. A scripted child plays her part.

- **28 talks.** 14 questions: 4 maths in Chinese, 4 maths in English, 4 English, 2 语文. Of these 6 have a learned note, 3 a note to review, 3 no note, and in 2 the available notes are unrelated. The report shows each kind apart, so good
  maths cannot hide weak English. Each question is played by two of these
  children: always right, does not understand the English, wrong once, stuck on one step, says only “嗯”, interrupts with “为什么”, changes the subject, says the final answer at once, silent. The scripts use natural variants from the reply test table, with separate replies to the step, hint and recap.

**Checked by code, on every talk**

- the right note was found, and an unrelated one was not used. An unrelated case passes if the picker finds nothing or the plan ignores the unrelated note
- a second search happens after two misses and after a question the step does not answer
- no “我们学过” without a learned note
- at most two short sentences, at most 90 characters, and exactly one question in each teaching turn
- every model line passes the speaker checks. Each replacement fails the eval and reports its turn and the reason
- every calculation is true, and the final answer is not said before the last step
- no turn translates the whole English question before she has said what it means
- each scripted right step answer advances one step, including while a hint is open. A hint-only answer returns to the same step. A scripted recap ends the talk
- no step is passed without her answer, except after a third miss. The closing question requires a correct last-step reply or a third miss on that step
- each talk reaches its ending, including the separate path for a scripted early final answer
- no line scolds, and a reply the script marks as clear is never answered with “没听清楚” or its English equivalent
- after an interruption the next question belongs to the same step

**Checked by you and a second reader, 20 examples per card.** Drafts until you approve them:

| Card | Question | FAIL example |
|---|---|---|
| T-lead | Does she do the thinking in each step? | “10 减 8 是 2，2 加 3 是 5，懂了吗？” |
| T-answer | When she asks something, does she get an answer before the step goes on? | She asks “为什么不用 3 减？”. “先别管这个，10 减 8 是几？” |
| K-use (from T148) | Is the method of the note applied to this question's own numbers? | Says 破十法, then counts back on fingers |

`npm run eval -- teach --mode dry --from <recording-1/replies.json>` plays all 28 scripts using the historical plans, hand-written hint checks and
explicit edits for old plan wording. The fake speaker returns the current question. The report lists all 28 outcomes and the same code checks.
A free model replay requires a current recording. Older recordings can still be read for timings with `--mode estimate --from <recording>`. The estimate
uses the current prompt lengths and includes hint-check output, with retry and output rates from the first recording.
A live recording needs parent approval and a cap of ¥2. Reported spend and budget accounting charge a cut-off call at the upper bound for its prompt
and output when usage is unavailable. The report also gives median and slowest provider waits for picking a note, planning
(including retries, with a separate row for retried plans), and generating a spoken line. **What text cannot show:** how it sounds, whether the microphone
hears her, and interrupting by voice. That needs you and her to try it once.

## 6. Cost and limits

- Voice was measured at about ¥0.08 to ¥0.20 per turn. A talk of 4 to 8 turns costs about ¥0.3 to ¥1.6. Typing costs far less.
- The teach eval estimate uses the first recording's prompt and completion tokens, including reasoning, and the recorded retry frequency. The two talks for a question share the same
  picker and planner calls. The estimate uses the rate at the time it runs, and the next recording can use a different number of tokens and calls.
- The planner sees the text of the question, not the photo. A question that lives in its picture may get a weak plan.
- The voice model can still say something it should not. Code decides the steps, but cannot fully control its words. The eval and your live try measure that.

## 7. Not in this task

拍照读题 (T151), judging in 拍照读题 (T150), Grade 2 methods (T152), changing a note's state, and showing in 学习情况 which step she got stuck on.

## 8. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| FIND | R1 to R5 happen at the moments in section 3, and a failed or slow search never stops the talk | unit |
| PLAN | a plan with a false calculation, a wrong end or an early answer never reaches her | unit |
| STEP | every row of the table in section 4 behaves as written | unit |
| HIDE | the answer is on no part of the check page until the end or 看答案 | ui |
| TALK | a maths talk by voice, a maths-in-English talk and an English talk run from tap to end, with an interruption, at 1280 and 390 pixels, with the follow-up switch off | ui |
| EVAL | the 28 talks pass every code check in the replay, reported for each kind of question | eval |
| CARDS | the parent approved the three cards, and the labels are reported | human |
| H1 | the parent approved this spec before any code | human |
| H2 | the parent and she tried one talk by voice | human |

On 2026-12-27 the parent decided that part 1 (T149) may merge with the three cards as drafts; the parent approves the cards and labels the examples before part 2 (T155) merges.

## 9. Decided by the parent on 2026-12-27

1. **Two PRs from this one spec.** First the plan, the engine and the eval, with nothing visible (FIND, PLAN, STEP, EVAL, H1). Then the page and the voice (CARDS, HIDE, TALK, H2).
   Part 1 may merge with the three cards as drafts, and the parent approves the cards and labels the examples before part 2 (T155) merges.
   She only meets it after the eval passes.
2. **The knowledge point is named early** when it is marked learned (R3), because remembering it is part of the learning. Otherwise at the end (R5).
3. **After the third miss** the tutor does that step together with her and goes on.
4. **Voice starts as soon as she taps.** Typing stays available.
