# SPEC: does the explanation use the right note, and is it good? (T148)

Status: written by the coordinating agent, approved by the parent on 2026-12-28 with the wording of both cards. Part of the [finish-first plan](../tasks/plan-finish-first.md).
Builds on T129/T156 (cards, sheets), T147 (profile, grade pack) and T149 (card K-use, eval layout). It goes in after them.

## 1. What is missing today

| Today | What it leaves open |
|---|---|
| `eval -- retrieval` checks which note is chosen | not what the explanation does with it |
| `eval -- practice` checks explanations: length, true calculations, going through ten | its explanations get no notes |
| `eval -- teach` checks the teaching talk | not the written explanation, which she gets when a question has no plan, or when the voice chat explains the sheet |

This eval follows one chain for each question: **question, her wrong answer, the note found, the explanation and hint, their quality**.

## 2. The questions

`qa/evals/explain/cases.json`: 20 made-up questions on five sheets of four, explained one sheet at a time as the app does. No real worksheet, no real note.

| Subject | Questions |
|---|---|
| Maths in Chinese | 8 |
| Maths in English | 4 |
| English | 4 |
| 语文 | 4 |

- Notes: 10 questions have a learned note, 4 a note to review, 3 have none, and for 3 only unrelated notes exist.
- Each case holds: question, her wrong answer (two are blank), right answer, the notes that fit, the mistake behind her answer in one line, and what shows that the note was used.
- **Telling notes.** The app's fixed Grade 1 rules already teach 凑十 and 破十, so an explanation can look right without reading the note. At least 6 of the 14 matching
  notes therefore teach something the fixed rules do not say, for example 平十法 (13 − 8: 13 − 3 = 10, 10 − 5 = 5), or a memory rhyme for 标调.

## 3. How it runs

It uses the app's own path: the note picker, the notes block, the explain prompt, the parser and the hint clean-up. Nothing is written to a database.

- `npm run eval -- explain`: free replay of the committed recording. Part of the offline step of `npm run verify`.
- `npm run eval -- explain --mode estimate`: prints the expected cost. No call.
- `ALLOW_SPEND=1 npm run eval -- explain --mode live --budget 2`: the parent runs it, once. It stops before a call that could pass the budget, and does not start without `--budget`.
- A changed picker, explain or hint prompt makes the recording out of date. The replay then fails and says so.

## 4. Checked by code

**Fails the eval**

1. The right note was not chosen for a question, or an unrelated note was. At most 2 of 20 may differ. The picker has its own eval; this limit only keeps the chain meaningful.
2. A false calculation, or no explanation.
3. The explanation says 我们学过 (or “we learned”) without a learned note.
4. A hint that gives the answer reaches her. The app drops such a hint with the filter practice uses, and for an English fill-in question with its own rule (`shared/src/hint-blank.ts`) (`explainItems`), so 听讲解 starts with the first step instead. The eval
   does not clean anything itself. It also fails on a Chinese answer named in the hint, which the filter does not catch.

**Shown to the reader, never fails alone**

5. The sign that the note was used is missing. Wording varies, so code only points at it. The report counts telling notes apart from the others.
6. The existing checks for maths explanations: number and length of sentences, answer first, not through ten. A telling note that teaches another way is exempt from “not through ten”.
7. Hints that the clean-up removed, with the reason.

The report has one row for each question with the whole chain, and totals for each subject and each kind of note, so good maths cannot hide weak English.

## 5. Checked by you and a second reader

Two new cards. The parent approved the wording on 2026-12-28. One sheet shows the 20 explanations; you label the same 20 for both cards.

| | K-note | E-mistake |
|---|---|---|
| Question | Does the explanation use the method of the note on this question's own numbers or words? | Does the explanation deal with the mistake in her answer? |
| PASS | 13 − 8, note 平十法: “13 先减 3 是 10，10 再减 5 是 5。” | 13 − 8 = 6: “6 多了 1 个。3 加 2 是 5，再数一次。” |
| PASS, borderline | uses the method without its name | names the mistake only in its last sentence |
| FAIL | says 平十法, then uses 破十法 | explains 13 − 8 well and never mentions her 6 |
| FAIL, borderline | shows the method on other numbers, not on 13 − 8 | “6 不对哦。” It does not say why |
| Not applicable | no note fits the question | she left it blank |

K-note is the written twin of K-use, which covers a whole talk. The wording stays apart because a talk is judged over several turns.

- The second reader is a fresh agent that does not see your labels or the code's results.
- Sheets for E-method (more questions, open since T129) and G-start (the hints) can be made from the same recording with `--from`.
- The labels are reported as counts. They do not block the merge; a weak result becomes its own task to improve the prompt.

## 6. Acceptance

| Id | Criterion | Kind |
|---|---|---|
| CASES | 20 questions with the counts of section 2; each telling note's sign is absent from the fixed rules | unit |
| PATH | the eval sends exactly the prompts the app sends for the same sheet, notes and profile | unit |
| CHECK | each check of section 4 has a reply that passes it and one that fails it | unit |
| HINT | `/api/explain` and the voice chat's sheet explanations drop a hint that gives the answer, and keep the explanation and the other hints | unit |
| SPEND | no call without `ALLOW_SPEND=1` and a budget; it stops before the budget is passed | unit |
| REPLAY | the committed recording passes checks 1 to 4, apart from the problems the parent accepted for that recording (section 8) | eval |
| CARDS | the parent approved K-note and E-mistake | human |

## 7. Not in this task

Changing the picker or the explain prompt, an AI judge, the talk (T149), explanations in 拍照读题 (T151), Grade 2 (T152).

## 8. Decided by the parent (2026-12-28)

1. The two cards are right as worded.
2. Labels do not block the merge.
3. The app removes a hint that gives the answer from explanations too, not only from practice (2026-12-29).
4. The recording of 2026-12-29 (¥0.18, 20 of 20 notes right) has two problems, and the parent accepted both: “I'm ok with the two failed ones and i prefer to ship the pr”.
   en4: the model skipped the last question of the sheet, so it has no explanation (follow-up). zh3: a false alarm, the answer 小 is only part of the word 大小 in the hint.
   They are listed in `qa/evals/explain/accepted.json`, bound to that recording's bytes. A new recording is judged from scratch.
