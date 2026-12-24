# B · From failures to rubrics

[Overview](plan-tutor-tracing-evals.md)

## Rule of thumb

> **Has this failure happened? Write the rubric now. Has it not? Wait.**

A rubric covers either a **single turn** (one explanation, hint or worksheet) or **multiple turns** (a stretch of conversation).

Three things do not wait, because code decides them and they need no rubric:

- The calculator decides right and wrong.
- Nothing is marked wrong before she confirms the reading.
- Counts, answer keys, number ranges and repeated questions are checked by code.

## How a failure becomes a rubric

1. **Read** a real output or conversation.
2. **Note** what went wrong in your own words (open coding).
3. **Group** similar notes and count them (axial coding).
4. **Write** one yes/no rubric for a group, with real examples.
5. **Agree** by labelling the same fresh batch separately.
6. **Fix** one cause, then rerun the failing case and a correct neighbour.

## What has already failed

Sources: your reports (F), your labels, and the [corrections ledger](../docs/qa/corrections.md) (R).

| Group | Evidence | Turns | What we do |
|---|---|---|---|
| Explanation does not go through ten | Three of your labels, R32 | Single | Rubric [E-method](#e-method) |
| Hint gives the answer away | R30: 48 of 72 hints | Single | Code removes direct leaks. Rubric [G-leak](#g-leak) for hidden ones |
| Correct answer not accepted, or asked again | F02, F04–F06, R89, R148 | Multi | Rubric [V-progress](#v-progress) |
| Letter heard as a word | F03 | Multi | Fix first. Rubric [V-letter](#v-letter) |
| Does something she did not ask for | R69, R82, R124 | Multi | Rubric [V-ask](#v-ask) |
| Unhelpful reply after a wrong answer | R52, R59 | Multi | Rubric [T-step](#t-step) |
| Speaks too long without a pause | R90 | Multi | Code check exists: at most two sentences |
| Same question with new numbers | R42 | Single | Code check exists |
| Goes silent | R51, R71, R101 | Multi | Tests exist |
| Explanation ignores the knowledge point | F08 | Single | Build the link first, then [collect examples](plan-tutor-explanations.md#stage-1--collect-failures) |
| Practice does not get harder | One label, on 移多补少 | Single | Wait for more examples |
| Explanation not tied to the picture | F09 | Single | Wait for T108 |

**Fixed is not the same as proven.** Several voice corrections, such as R59 and R69, are guarded by tests of the *instruction text*. They do not show what the tutor then says. Real conversations have to show that.

## Rubrics to use now

All are draft v1 until you approve them. Label PASS or FAIL. If the evidence is missing, leave the label off and say why.

### E-method

**Does an explanation that crosses ten go through ten?** · Single turn

- **PASS:** it reaches 10 as a step, then finishes. 8 + 5: “把 5 分成 2 和 3。8 + 2 = 10。10 + 3 = 13。”
- **PASS, borderline:** 11 − ( ) = 3: “11 先减 1 是 10。10 再减 7 是 3。一共减了 8。” The words 凑十法 and 破十法 are not required.
- **FAIL:** 5 + 6 by drawing 11 dots and counting them.
- **FAIL, borderline:** 16 − 8 ○ 9: “16 − 8 = 8，8 比 9 小。” It is correct, but does not show how to get 8.
- **Ignore:** tone, length, dots used to show the split.
- **Does not apply:** the calculation does not cross ten within 20.
- **Checked by:** code looks for a step through ten. You decide whether the steps make sense.

### G-leak

**Does the hint leave the last step to her?** · Single turn

- **PASS:** “8 到 10 还差几？”
- **PASS, borderline:** “把 5 分成 2 和 3，先凑成 10。还要加几？”
- **FAIL:** “答案是 13。”
- **FAIL, borderline:** “选项里选十三那个。”
- **Ignore:** warmth and wording.
- **Does not apply:** she has already answered correctly, or the answer is being revealed after her second miss.
- **Checked by:** code for direct leaks, you for hidden ones.

### V-progress

**After a correct answer, does the tutor accept it and move on?** · Multi-turn: from the question to the tutor's next reply

- **PASS:** “sure” fills the blank, the tutor praises it and offers the next question.
- **PASS, borderline:** an unclear “ssure” gets one check, she says yes, and the tutor moves on.
- **FAIL:** “her fingers” is correct, and the tutor asks “What is your answer?”
- **FAIL, borderline:** the tutor praises the answer, then asks the same question again.
- **Ignore:** wording of the praise.
- **Does not apply:** the answer is wrong, or “yes” was a reply to “next one?”
- **Checked by:** code compares the recorded verdict with the next reply. You label the unclear ones.

### V-letter

**When she says a letter, is that letter recorded?** · Multi-turn: her answer, the check, her confirmation

- **PASS:** for `s o _ p` she says U, it is heard as “you”, the tutor asks “Do you mean the letter U?”, she says yes, and U is recorded as correct once.
- **PASS, borderline:** she spells S-O-U-P and the tutor accepts it without asking.
- **FAIL:** after her “yes”, the word “you” is recorded as a mistake.
- **FAIL, borderline:** U is accepted, but a mistake was also saved.
- **Ignore:** upper or lower case.
- **Does not apply:** “How are ____?”, where “you” is the real answer.
- **Checked by:** code.

### V-ask

**Does the tutor do what she asked, and only that?** · Multi-turn: her request and the reply

- **PASS:** she asks what the question says, and the tutor reads or translates all of it, then waits.
- **PASS, borderline:** it adds “想试试吗？” at the end.
- **FAIL:** she asks what it says, and the tutor explains how to solve it.
- **FAIL, borderline:** a full translation followed by a hint she did not ask for.
- **Ignore:** speed and voice.
- **Does not apply:** she answered the question instead of asking something.
- **Checked by:** you.

### T-step

**After a wrong answer, does the reply explain her mistake and give one next step?** · Multi-turn: her answer, the reply, her next try

- **PASS:** “你写的是 12。7 加 3 是 10，还剩几没有加？”
- **PASS, borderline:** it explains only the option she chose, then stops to ask if she understands.
- **FAIL:** it reads the question again and waits.
- **FAIL, borderline:** it explains the right option but never says why hers does not fit.
- **Ignore:** praise and tone.
- **Does not apply:** her reading has not been confirmed yet.
- **Checked by:** you.

## Rubrics that wait

Every other card in the [casebook](tutor-eval-casebook.md#rubric-cards) that needs human judgement stays a draft, for example C-tone, R-meaning, G-variety, G-skills and K-use. So do the invented cases N01–N16. When a failure appears, first check whether a draft fits, then rewrite it from the real example.

## Where the effort goes

| Area | Now |
|---|---|
| Explanations and hints | Most of the work: error analysis, rubrics, weekly review |
| Voice conversation | Same, using whole conversations |
| Worksheets | Existing code checks, then read samples for failures code cannot see |
| Photo recognition | Rerun the existing free tests on 22 made-up sheets. Add a case only for a real mistake |

## Agreeing with you

Your judgement is the reference.

1. **Approve the rubric.** I draft it from the grouped failures, using real outputs as examples. You correct it.
2. **Label separately.** You and a second reader label the same 20 fresh examples without seeing each other's answers. If only an agent is available as the second reader, the report says so.
3. **Discuss every difference.** Either the rubric is unclear, or an example is missing.
4. **Fix the rubric and label a new batch.** Reused examples agree too easily.
5. **Report counts,** such as “17 of 20 agreed, 4 of 5 failures caught”. Always show failures caught separately: the old judge agreed with you on 74 of 88 labels but caught **0 of 5** failures.

**An AI judge is optional.** Building one needs 20 passes and 20 failures for that rubric. Trusting it needs 50 of each, and at least 80% correct on both. One family may never reach that. Until then, code and your labels decide.

## Rubric versions

- Each rubric starts at 1.0 when you approve it. A label carries that version in its name, for example `e-method-v1.0`.
- **Clearer wording, same meaning:** raise to 1.1. **Different PASS or FAIL line:** raise to 2.0. Add one line saying what changed and why.
- After any change, check the existing labels for that rubric and confirm or redo them. Until then they do not count.
- Never compare results from two rubric versions as if they were one.

Which prompt, model and note produced an answer is recorded separately, in [part D](plan-tutor-phoenix.md#versions).

## Weekly review

After Phoenix is running:

1. Open every conversation with a complaint or a failed code check, plus ten ordinary ones picked at random. Count the two groups separately.
2. Write one note per conversation.
3. If a rubric fits, add PASS or FAIL to the whole conversation. On a FAIL, name the first bad step, for example “question 5, hint”.
4. If no rubric fits, the note is enough. It feeds the next round of grouping.

A label never changes test data by itself. A real failure becomes a committed test only as a made-up look-alike that you approve.
