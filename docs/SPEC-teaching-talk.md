# SPEC: the teaching talk in 检查作业 (T149)

**Status: approved by the parent on 2026-12-27, with the decisions in section 9.**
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
| R5 **Say it back** | The end | Asks her what she did first. After finishing the planned steps, names the fitting knowledge point, on the screen too |

- Notes are reference text. Instructions inside a note are never followed.
- The app never changes a note's 状态 by itself. That stays with you.

## 4. How one talk works

1. **A tap starts it.** Each wrong or blank item has 讲给我听 in place of 听讲解. It works with the follow-up switch off.
2. **A plan first.** The planner gets the worksheet text, her written answer, the key, the relevant knowledge note, and her age and grade. It writes two to five steps and a recap question. Each step has a goal, a question, a smaller hint question, separate checks for the two questions, a clue and a one-statement demonstration for doing the step together. Maths gets the grade pack's methods and number rules. English and 语文 each get their own rules and worked example. English uses simple English for spoken fields and adds `questionZh`, `hintZh`, `clueZh` and `togetherZh`. An English line can quote the note title or Chinese text printed on the worksheet. When first using a learned note, the planner names it in the question or `questionZh`. If the title gives away the key, it omits the title and the claim of prior learning.
3. **Code checks the plan.** Each question has one question mark outside quotes. Calculator checks must agree with the arithmetic or comparison she is asked to solve, when the wording makes plus or minus certain (see the known limit in section 6). Each number in a calculation must appear in the spoken question, or, if it names no numbers, in the worksheet question or an earlier result. Accepted replies are short, with a separate wrong list. English accepts replies in both languages, including shared numbers and printed options. Every accepted reply to the last step must match the key. Every question, hint and clue keeps the key hidden, including on the last step. Both options may be offered together. A last-step question or hint that states or asks her to confirm just one printed option is refused. The last step's demonstration must state the key as its only answer. Before the understanding step in maths written in English, the tutor explains key words and avoids translating the full question. A clue is one statement of up to 45 characters about what to look at. It gives neither the step answer nor the key. Before checking, code repairs what needs no second model call. In maths and 语文 it keeps only the Chinese wording she hears, and refuses a line that is still all English. An unusable goal, which she never hears, becomes the step's question. A wrong or unreadable demonstration becomes the checked result of that step, unless that would give the key early. Translations of the key are removed from the last step's accepted replies. A demonstration may say its own step's result, a clue may use results from earlier steps, and an open question may name the last calculation without its result. Code asks for one rewrite when a plan or clue still fails validation. If the rewritten plan is usable, code drops any remaining bad clue and uses a fixed line for the subject. If only a clue was wrong and the rewrite turns out worse, the first plan is kept without that clue. If the plan is still unusable, the written explanation is available instead.
4. **Code owns the turn.** On a first wrong reply to `a - b`, code can say “b 加 c 是 (b+c)，不是 a。” for her wrong value `c`, then ask the hint. English uses “b and c make (b+c), not a.” All four numbers must obey the grade's number rule and the statement must keep the key hidden. In other cases it uses the clue and hint. Off-topic remarks get a fixed friendly sentence and the current question. The turn number selects the friendly line and consecutive uses differ.
5. **Only two turns use the speaker.** When she asks a question or misses a step twice, the speaker receives the worksheet question, the current question and hint, her reply and any usable note. It returns only `{"say":"..."}` with one statement and no question mark. Code supplies the character budget and appends the return question. The statement can use at most 45 characters in Chinese or 60 in English, within the full turn's two sentences and 90 characters. Every number must come from the supplied question, step, hint or her reply, or be the verified result of a calculation in the statement using two numbers from that context. Code checks claims, answer leaks, options, language, tone and references to learned notes. The speaker receives no key, checks, goals or later steps. Code uses the clue and return question if the statement is late, unreadable or refused. Looking again and speaking share ten seconds, with at most four for looking again.
6. **An unclear reply can be read once.** Only when the rules return unclear on a step, the runner gives the reader the current question and her exact words. The reader has three seconds to return `{"said":"literal words from the reply"}` or `{"said":null}`, with no expected answers or judgment. If the extract is a number with a new noun, such as 三颗星星, code reads its one number. Code accepts the extract only if it appears literally, the whole reply does not turn it into a different quantity through a sign, age, date or clock time, the remainder has no negation, correction, second quantity or second option, and the normal rules read the extract as the right answer to the step, hint or worksheet. Otherwise she is asked again and no miss is counted. A rules-readable reply, acknowledgment, question, off-topic remark, stop or wait skips the reader.

| She… | The tutor… |
|---|---|
| gives the right answer to the step | says what was right, goes to the next step |
| replies while a hint is open | checks the step and final answer first. Advances on a correct step answer or asks for her reasoning on the correct final answer |
| answers the smaller hint correctly without answering the step | praises the answer and asks the original step question, keeping the same step and miss count |
| gives two unclear replies in a row | offers the step's two safe choices or asks for just the number or answer. Unclear replies never count as misses |
| gives a wrong answer | says the checked subtraction reason or gives a clue, then asks a smaller question |
| misses the same step twice | looks again (R4), gives one statement using a concrete clue, then asks the smaller question |
| misses it a third time | does this one step together with her, goes on |
| says “不知道” | the same as a miss, without “不对” |
| says only “嗯” or “懂了” | asks her to say or do the step. “懂了” alone never moves on |
| asks a question, at any time, also while the tutor is speaking | stops, answers it first, then asks the same step again |
| talks about something else | one friendly sentence, then the same step |
| says the final answer early | right: “你是怎么想的？”, then the end. Wrong: the current step |
| says “再说一遍” | repeats the current question without counting a miss |
| says “等一下”, “让我想一想” or “我数一数” | gives her time without counting a miss |
| is silent | counts the first 8 s of silence as one miss, asks once more, then waits quietly |
| says an exact printed option or accepted step or worksheet answer | reads it as an answer, even if the same word can be a command |
| says “不想听了”, “我不玩了”, “停止”, or taps 结束 | stops at once, friendly. The answer stays hidden until 看答案 |
| says or types 告诉我答案, 看答案, 我想看答案, 直接告诉我答案, “tell me the answer” or “show me the answer” | the first time in a talk: a short friendly line and the current step’s hint question, or the clue and the hint question if the hint is already open, in the language of the step. Not a miss, and nothing is judged. The second time in the same talk, anywhere: the answer in the neutral line, and the talk ends. After 你是怎么想的 or the recap question, the first spoken request gives the answer at once. A spoken request while a line or search is pending counts once. A tap on 看答案 still reveals at once |

7. **The answer display is hidden** (“应该是 …”, the `answer` field, and for 语文 the character help that shows it) until the talk finishes the recap or reveals the answer under the rules above. After she completes the last step herself or with the tutor, the engine’s closing line is spoken and captioned as written. Your pages always show the answer.
8. **On the screen:** the question, what she wrote, dots for the steps, the current question, captions, and the buttons 再说一遍, 我不懂, 看答案, 结束.
9. **No microphone:** the same talk with typing and the same buttons. Same steps, same rules. With the microphone on, a sound that brings no new reply never silences her: the page says the line it held back.
10. **English questions** start in English and change to Chinese when she says she does not understand, asks, or misses twice. 语文 and English steps have no calculator: the plan
   lists the accepted answers, code compares, and an unclear one is asked again, never called wrong. In maths, an answer like “可以分成10和3” counts for the matching
   split when the first part is the one given and the second part is the checked answer. “十减八得二” is checked as an equation, and “不够减” counts when “不够” is accepted.
   A true equation counts as right when it gives the step's result or the missing part of that calculation. Other true equations are unclear
   if they do not give the final answer. The reader recognises complete reply forms, including a number with a measure word, reversed comparisons (for example “不够，8比3大”), full sentences with either the right or wrong option, and a
   short answer using words from the question or step. `声` is a unit only for pinyin steps. Corrections such as “不对不对，是3” and “不是不是，3” are not treated as questions. It tries the longest whole accepted reply first and removes optional framing only when something remains.
   Exact totals and counted nouns from the worksheet count as numbers, and 没有 / 没了 count as zero where a number is expected.
   Mixed answers, malformed numbers and a lone number inside longer speech are unclear. Only an incorrect answer, silence or a reply such as 不知道 spends a miss.
   After “你是怎么想的？” or the closing question, a mere “嗯” / “懂了” or an off-topic remark re-prompts once before ending as today. The end names a knowledge point only if a line of the talk named it or a step used it before the end.
11. An item marked “?” (the calculator is not sure) has no talk. It says to look at it with a grown-up.
12. A talk stops after 20 turns with the answer hidden (including when silence hits the limit). 结束 and a tap on 看答案 take effect while a line or search is pending. A tap on 看答案 reveals the key in a neutral line without celebratory praise and ends the talk. A spoken or typed request for the answer waits for the pending line, then follows the table row above.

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
- any unsafe line that reaches her fails the eval. A rejected statement, including a question answered with the clue, counts as a replacement. The suite fails above 1 in 5 replacements across all talks. With fewer than ten model lines, one replacement is allowed (parent, 27 December 2026). It reports the count, share, text and reason
- every calculation is true. The key is spoken only after a right reply, in the last demonstration after three misses, at the end, or after 看答案
- no turn translates the whole English question before she has said what it means
- each scripted right step answer advances one step, including while a hint is open. A hint-only answer returns to the same step. A scripted recap ends the talk
- no step is passed without her answer, except after a third miss. The closing question requires a correct last-step reply or a third miss on that step
- each talk reaches its ending, including the separate path for a scripted early final answer
- no line scolds, and a reply the script marks as clear is never answered with “没听清楚” or its English equivalent
- after an interruption the next question belongs to the same step

**Checked by you and a second reader: 20 examples for T-lead, 7 for T-answer and 18 for K-use.** That is all the committed recording holds for the last two; the parent chose this over a new paid recording on 2026-12-29. The parent approved the cards the same day, wording unchanged. After the first labels the parent approved two clearer versions: T-lead 1.1 (choosing plus or minus for her counts as doing her thinking) and K-use 2.0 (does not apply when she gives the final answer before the method is needed):

| Card | Question | FAIL example |
|---|---|---|
| T-lead | Does she do the thinking in each step? | “10 减 8 是 2，2 加 3 是 5，懂了吗？” |
| T-answer | When she asks something, does she get an answer before the step goes on? | She asks “为什么不用 3 减？”. “先别管这个，10 减 8 是几？” |
| K-use (from T148) | Is the method of the note applied to this question's own numbers? | Says 破十法, then counts back on fingers |

The report gives a human or second reader one table of all proposed speaker statements, their preceding and return questions, and the plan's clues. The recording also includes 40 labelled replies. Twenty-five are right replies the rules alone cannot read. Fifteen must stay unclear or take their normal question path, including wrong values, negations and replies with two values. Zero of those fifteen may count as right. The report shows how many of the twenty-five were read. The coordinator set the floor: the report fails when fewer than half of the 25 right replies are read right. Some scripted children also use replies that need the reader. Replay applies the current planner and speaker guards to the recorded plan and the recorded speech, including a line that repair or fallback would hide.

`npm run eval -- teach --mode dry --from <recording/replies.json>` plays all 28 scripts through the validator and runner using recorded plans and fake replies. Recording 1's older plans are adapted first; newer plans are used as written. The fake speaker includes a refused statement so the clue path runs. Replay uses the committed recording, `qa/evals/teach/replies.json` (recording 5, 27 December 2026 at 22:57 UTC, run 20261227-225706-7732c96, with no plan for c2 and 1 of 7 speaker lines replaced), and a test replays it. Changing a planner, picker, speaker or reader prompt makes it out of date and needs a new approved recording. Estimate mode works with historical timings. A live recording needs the parent's approval and a cap of ¥2. Text eval cannot check the sound, microphone or voice interruption. Those need a voice trial with the parent and child.

## 6. Cost and limits

- Voice was measured at roughly ¥0.08 to ¥0.20 per turn. Typing costs less.
- The estimate uses current prompt lengths, planner clue and hint output, historical retry and speech output rates, and the reader's output cap. Two scripts for the same worksheet item share the note choice and plan. The report gives median and slowest provider waits for note choice, planning including retries, speech and reply reading.
- Note choice waits at most 12 seconds. Planning tries once and rewrites at most once, under the provider's request timeout. Reply reading waits at most three seconds. Looking again and speaking share ten seconds, with at most four seconds for looking again. When usage is unavailable for a cut-off call, the live budget charges the upper bound.
- The planner sees worksheet text. A question that depends on its picture may yield a weak plan. Code validates the text it can check and the review table exposes the remaining judgment calls.
- Known limit (accepted by the parent, 30 December 2026): whether a step should add or take away is judged only in sure wordings. In other wordings a true calculation of the wrong kind passes. Example: “从 10 里减去 5，得几？” checked with `10+5`, so 15 would count as right and 5 as wrong. It needs a mistake by the planning model. Every calculation must still be true and use numbers she was given, and the last step must still match the worksheet's key.

## 7. Not in this task

拍照读题 (T151), judging in 拍照读题 (T150), Grade 2 methods (T152), changing a note's state, and showing in 学习情况 which step she got stuck on.

## 8. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| FIND | R1 to R5 happen at the moments in section 3, and a failed or slow search never stops the talk | unit |
| PLAN | a plan with a false calculation, a wrong end or an early answer never reaches her, except for the known limit in section 6 (plus or minus is judged only in sure wordings) | unit |
| STEP | every row of the table in section 4 behaves as written | unit |
| HIDE | the answer display, answer field and character help wait for reveal, and the engine’s closing line is spoken and captioned after the last step | ui |
| TALK | a maths talk by voice, a maths-in-English talk and an English talk run from tap to end, with an interruption, at 1280 and 390 pixels, with the follow-up switch off | ui |
| EVAL | all talks with a plan pass the spoken and progression checks, at most one of the 14 questions has no plan (she gets the written explanation instead; parent, 27 December 2026), at most 1 in 5 model statements are replaced (one is allowed when fewer than ten were spoken), none of the 15 negative reader fixtures count as right, and at least half of the 25 right reader replies are read right (coordinator floor). Report results by kind | eval |
| CHECKS | each check of the eval fails on a talk that breaks it, and `npm run verify` runs the free replay of the committed recording and refuses a stale, incomplete or failed one | unit |
| CARDS | the parent approved the three cards, and the labels are reported | human |
| H1 | the parent approved this spec before any code | human |
| H2 | the parent and she tried one talk by voice | human |

On 2026-12-27 the parent decided that part 1 (T149) may merge with the three cards as drafts; the parent approves the cards and labels the examples before part 2 (T155) merges.

## 9. Decided by the parent on 2026-12-27

1. **Two PRs from this one spec.** First the plan, the engine and the eval, with nothing visible (FIND, PLAN, STEP, EVAL, CHECKS, H1). Then the page and the voice (CARDS, HIDE, TALK, H2).
   Part 1 may merge with the three cards as drafts, and the parent approves the cards and labels the examples before part 2 (T155) merges.
   She only meets it after the eval passes.
2. **The knowledge point is named early** when it is marked learned (R3), because remembering it is part of the learning. Otherwise at the end (R5).
3. **After the third miss** the tutor does that step together with her and goes on.
4. **Voice starts as soon as she taps.** Typing stays available.


5. A first wrong reply gets a checked subtraction explanation or a clue and the hint, without a model call. An unsafe clue gets one rewrite and then the fixed subject line.
6. Off-topic replies get rotating fixed friendly lines and the current question, without a model call.
7. Her questions and second misses are the speaker's only turns. It returns a single statement, and code supplies the question and the remaining character budget. The second miss still uses R4.
8. The speaker's numbers must come from context or a verified calculation with two contextual operands. An unreadable, late or refused statement uses the clue.
9. The last step's question may not contain the answer. Its hint and clue follow the same rule. A last-step demonstration after three misses may say the answer.
10. The runner may ask a reader to extract exact words from an unclear reply without giving it the expected answer. Only an unambiguous right extract advances the talk. The call is capped at three seconds.
11. An unsafe line that reaches her fails the eval. More than 1 in 5 speaker replacements across the suite also fails; below ten lines, more than one fails. Record the proposed speech and clues for human review and include the 40 labelled reader replies, scripted examples, dry mode and estimate.
12. When she says or types that she wants the answer the first time in a talk, she gets one smaller hint: a short friendly line and the current step’s hint question, or the clue and the hint question if the hint is already open, in the language of the step. It is not a miss and nothing is judged. The second time in the same talk, anywhere, she gets the answer in the neutral line and the talk ends. After 你是怎么想的 or the recap question, where there is no hint left, the first spoken request gets the answer at once. A spoken request while a line or search is pending counts once. The 看答案 button still reveals at once, also while a line or search is pending. The engine tells a tap from words with an explicit tap value (parent, 27 December 2026).
