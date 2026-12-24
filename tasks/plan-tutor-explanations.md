# A · Explanations from knowledge points

[Overview](plan-tutor-tracing-evals.md) · Covers F08 and F09.

## The rule

| The question… | Tutor explains it with… |
|---|---|
| has a linked knowledge point | that point only. No search |
| has no link | the best match from a search on **that one question** |
| has no link and no good match | the normal Grade 1 method, without saying “we learned this before” |

Example: 8 + 5 is linked to 凑十法. When she gets it wrong, the explanation receives the 凑十法 note and nothing about shapes or clocks.

## Where the link is lost today

The link already exists at the start. Code stamps every question made from a chosen knowledge point with its ID ([worksheet.ts](../backend/src/brain/worksheet.ts), [practice route](../backend/src/routes/practice.ts)). It gets lost on the way to the explanation.

| Where | Today | Change |
|---|---|---|
| Worksheet from knowledge points | Every question is linked | Keep |
| Worksheet from past mistakes | The mistakes' points are merged into one text and the questions get no link | Generate per point, as the knowledge worksheet does. Each question keeps its link |
| Practice on screen | First miss shows a hint. Second miss shows only the answer, **with no explanation** | Add a “讲给我听” button that explains from the linked point. One tap is one paid call |
| Practice by voice | Questions are made from a skill name, so they have no link. The voice model explains on its own, with up to 20 notes from all subjects loaded when the chat starts | When the skill matches a knowledge point, make the questions from it and link them. Send that point's method with the result of her answer. No extra call |
| Printed, then photographed | The photo has no link | Save each generated question on the server with its link. When the photographed text matches exactly, restore the link. Otherwise search |
| 检查 and voice homework | All questions are joined into one text, and up to 20 notes from the subject go into the prompt | Use the rule above, one question at a time |
| 拍照读题 | Up to 20 notes, ordered by whether the question contains the topic name | Same |

This matches your F08 report: notes are added even when nothing matches ([teachingContext](../backend/src/memory/knowledge.ts)).

## Order of fixes

| # | Fix | Why here | Cost |
|---|---|---|---|
| 1 | Write the [retrieval cases](#small-retrieval-eval) and score today's behaviour | Gives a baseline to beat | Free |
| 2 | Build the one function (link, search or nothing) and use it in 检查, voice homework and 拍照读题 | Removes the unrelated notes you reported. School worksheets never have a link, so search matters most here | Free to test |
| 3 | Add the [version stamp](plan-tutor-phoenix.md#versions) to every model call and eval recording | Must exist before step 5, or we cannot say which prompt or note produced a failure | Free to test |
| 4 | Keep the link in worksheets from mistakes and in voice practice, and give the voice model that point | Uses the function from step 2 | Free to test |
| 5 | [Collect about 40 explanations](#stage-1--collect-failures), group the failures, write rubrics, fix the largest group | Only useful once the right point arrives | Approved budget |
| 6 | Add the “讲给我听” button | She gets it after the explanations have been checked | One paid call per tap |
| 7 | Save generated questions and restore the link after a photo | Most work, least urgent: search covers these until then | Free to test |

Do not remove the 20 notes before search works. Today's list is noisy, but it usually contains the right note.

## How to build it

1. **One function decides.** It takes one question and returns `link`, `search` or `none`, plus the points to use. Every place in the table calls it.
2. **Use the whole note.** Notes are cut to 200 characters today because 20 of them share the prompt. One point leaves room for the full method and its 易错点.
3. **Keep the search simple.** Same subject only, at most two points. Keep the exact topic and skill match that [already exists](../backend/src/memory/links.ts), but expect BM25 to do the work, because her real titles are whole sentences. Use BM25 keyword search in SQLite, with Chinese indexed in pairs of characters. Search with the question's skill name as well as its text. Set a minimum score, and return nothing below it. The [retrieval eval](#small-retrieval-eval) decides the settings.
4. **A search result is a guess.** Record it as `search`, never as a link. You can confirm it with the existing 关联 button in 学习情况.
5. **Nothing else changes.** The calculator still decides right and wrong. Notes stay reference text, and instructions inside them are ignored. A deleted point counts as no link.

### Ordinary tests, written with the code

These check that the wiring works. They need no rubric.

- Every question in a knowledge worksheet has a valid link in the same subject.
- Two questions on one sheet with different points each get their own point.
- A linked question never triggers a search.
- An unlinked 8 + 5 with the skill 20以内的进位加法 finds the matching note. An unlinked question with no matching note gets nothing.
- A printed question that is photographed gets its link back. A changed question does not.

**One gap to watch.** The code records which point a question was *made from*. It does not check that the question really practises that point. Look for this while reading, and add a check only if it happens.

## Small retrieval eval

It asks one question: **did the right note reach the prompt?** Code scores it, so it needs no rubric and no model calls. It also does not break the “failures first” rule, because F08 is a failure you reported.

**Cases.** Start with 30 made-up questions and about 15 made-up notes. Each case lists the right note, or “none”. You confirmed [the list](draft-retrieval-cases.md) on 2026-12-22.

| Kind | Cases | Example |
|---|---|---|
| One right note | 14 | 8 + 5 → 凑十法 |
| Two right notes | 4 | 16 − 8 ○ 9 → 比大小 and 破十法 |
| Similar notes | 4 | 16 − 8 → 破十法, not 凑十法 |
| No right note | 8 | 45 + 20, with no note about it → nothing |

Cover maths, 语文 and English. Use 20 cases to choose the settings and keep 10 unseen for the final check. Another 32 cases (21 Tune, 11 Final) use her real notes, because made-up notes are shorter and neater than real ones. They stay in the ignored `qa/evals/private/retrieval/`, are scored separately against the same bar, and need a private copy of the notes so that later edits do not change the score.

**What the real notes show (2026-12-22).** There are 37, for maths and English only. None of their titles equals a skill name or appears inside one of the 32 questions, so exact matching finds nothing and keyword search must do the work. 18 are longer than the 200 characters used today.

| Measure | Proposed bar on the 10 unseen cases |
|---|---|
| Right notes found | At most one missed |
| Unrelated notes added | At most one |
| Nothing returned when nothing fits | Every time |

Also run the linked questions: each must return its own point without a search.

**Today's score (2026-12-22).** Tutor's own code on all 62 confirmed cases, no model calls:

| Where | Notes | Right notes found | Unrelated notes per question | Correctly returned nothing |
|---|---|---|---|---|
| 检查, one question at a time | Made-up | 26 of 26 | 4.4 | 0 of 8 |
| 检查, one question at a time | Hers | 29 of 29 | 17.0 | 0 of 4 |
| First step of 拍照读题 | Hers | 18 of 29 | 19.3 | 0 of 4 |

检查 always contains the right note because it sends every note in the subject. That holds only up to 20 notes: English already has 20, so the next one pushes the oldest out. The first step of 拍照读题 takes the newest 20 notes across all subjects, so older ones never arrive. Her follow-up questions there do filter by subject. 15 of the 21 right notes in her cases are also cut at 200 characters.

**First trial.** On 2026-12-22 I tried 16 made-up questions against 10 made-up notes. This was a throwaway script, not Tutor's code.

| Method | Right notes found | Unrelated notes added | Correctly returned nothing |
|---|---|---|---|
| All notes, as today when there are 20 or fewer | 13 of 13 | 147 | 0 of 4 |
| Exact skill name only | 5 of 13 | 0 | 4 of 4 |
| BM25 on the question text | 5 of 13 | 2 | 4 of 4 |
| BM25 on question and skill name | 12 of 13 | 15 | 0 of 4 |
| The same, with a minimum score | 12 of 13 | 0 | 4 of 4 |

The skill name and the minimum score both matter. The last row is flattering, because the score was chosen from these same cases. The one miss was 16 − 8 ○ 9: its skill is 比大小, so nothing pointed to 破十法. Code can detect that a calculation crosses ten and add that to the search.

**Final check (2026-12-22): keyword search misses the bar.** The search built in step 2 (`fix/f08-note-search`, 51ad638, not pushed) was run once on the 21 unseen cases, with skill names:

| Cases | Right notes found | Unrelated notes added | Correctly returned nothing | Bar |
|---|---|---|---|---|
| Tune, made-up (20) | 17 of 18 | 1 | 5 of 5 | Met |
| Tune, hers (21) | 17 of 20 | 2 | 2 of 2 | Missed by one |
| Final, made-up (10) | 6 of 8 | 0 | 3 of 3 | Missed |
| Final, hers (11) | 5 of 9 | 2 | 2 of 2 | Missed |
| Same 21 Final cases, today's app | 17 of 17 | 233 | 0 of 5 | Missed |

- **No shared words (cases 2, 20, 41):** in a word problem the method follows from the calculation, not from the words. Search returned nothing.
- **Wrong note won (36, 38, 52):** everyday words outweighed the topic.
- **What this means:** lowering the minimum score cannot fix the first group, because those notes score zero. Embeddings are unlikely to either: a story about fish is not close in meaning to a method for crossing ten.
- **These 21 cases are now spent.** Next method: the explaining model picks the note from the titles. The [new unseen set and ¥5 limit](draft-retrieval-cases-2.md) are confirmed.

**Model picks the note, first paid run (2026-12-22, 5a997c3).** The explaining model saw note titles only. All 62 old cases, one run, ¥0.09 in total:

| Cases | Right notes found | Unrelated notes added | Correctly returned nothing | Bar |
|---|---|---|---|---|
| Made-up (30), one question per call | 26 of 26 | 0 | 8 of 8 | Met |
| Hers (32), one question per call | 27 of 29 | 4 | 2 of 4 | Missed by one unrelated note, and two “nothing” cases |
| Hers (32), six questions per call | 27 of 29 | 3 | 2 of 4 | Missed on the two “nothing” cases |

- **Where it failed (36, 46, 51, 59, 62):** mostly the judgement calls. A title alone does not say that a note is about two-digit numbers.
- **Speed:** one question took 1.0 s on average and 3.6 s at most. A call with six questions once took 26 s.
- **Next version:** one call per question, sent together; the model also sees the first lines of each note. The 20 unseen cases have not been used.

**Second paid run (2026-12-22, bdb0665): one call per question, with the first 120 characters of each note.** All 62 old cases, three runs, ¥0.16:

| Cases | Right notes found | Unrelated notes added | Correctly returned nothing | Bar |
|---|---|---|---|---|
| Made-up (30) | 26 of 26 in every run | 0 | 8 of 8 | Met |
| Hers (32) | 26, 26 and 28 of 29 | 3 in every run | 2 of 4 | Missed on 59 and 62 |

- **Case 59, label changed after seeing this result.** The parent decided that her two-digit adding note is “also fine” for 8 + 5, because its third part teaches carrying ten. It was “nothing fits” before.
- **Case 62, a real mistake.** A missing-letter question got a food note that contains the word. The prompt now says that a spelling question needs a note about letters, sounds or spelling.
- **Speed:** 1.0 s on average, 2.9 s at most.

**Third paid run (2026-12-22, 9af2635): the spelling rule added.** All 62 old cases, three runs, ¥0.15:

| Cases | Right notes found | Unrelated notes added | Correctly returned nothing | Bar |
|---|---|---|---|---|
| Made-up (30) | 25, 25 and 26 of 26 | 0 | 8 of 8 | Met |
| Hers (32), labels at the time | 27, 28 and 25 of 29 | 1, 0 and 2 | 3 of 3 | Missed in the third run, by one right note |

- **Case 62 is fixed:** no note in all three runs.
- **Cases 43 and 51, labels changed after seeing this result.** The parent decided both. In 43 either note about differences now counts, because both teach finding the smaller number. In 51 only the main note is required and the second is “also fine”, as in cases 50 and 52. Without these changes the third run is a fail.
- **Cases 36 and 48 stay real misses.** One call for case 48 passed the 10-second limit, so that question used the keyword search.
- **Next:** the 20 unseen cases, three runs, with the picker unchanged and their labels as agreed before any run.

**Fair test on the 20 unseen cases (2026-12-22, eb5b223, picker unchanged since 9af2635): not passed.** Three runs, ¥0.06. The bar, agreed before the run, had to be met in every run: at most 2 missed, at most 2 unrelated, nothing whenever nothing fits.

| Method, same 20 cases | Right notes found | Unrelated notes added | Correctly returned nothing | Bar |
|---|---|---|---|---|
| Model picks, run 1 | 16 of 17 | 1 | 3 of 4 | Missed |
| Model picks, run 2 | 16 of 17 | 0 | 4 of 4 | Met |
| Model picks, run 3 | 17 of 17 | 1 | 3 of 4 | Missed |
| Keyword search | 5 of 17 | 6 | 4 of 4 | Missed |
| Today's app (every note of the subject) | 17 of 17 | 238 | 0 of 4 | Missed |

- **The one failing case (78):** changing a 10-yuan note into 5-yuan notes got the part-and-whole note in two of three runs. The label sheet had already listed that note as tempting but wrong, so the label stays.
- **These 20 cases are now spent.** Any change to the picker needs new unseen cases before a new claim.
- **Spent in total:** about ¥0.46 of the ¥5.
- **Decision (parent, 2026-12-22):** use the picker with this known miss on record. The bar stays, and the PR says the unseen test was not passed.
- **Scope:** the 检查 and voice homework explanations. 拍照读题 and its live page keep what they get today, up to 20 notes of the subject. Keyword search is too weak to replace that, so a pick for those pages is a separate later task.
- **Watch the 20-note limit:** she has 20 English notes now. With one more, those pages stop sending one of them.

**Search or writing?** When an explanation fails in stage 1, first check whether the right note was in the prompt. If not, fix the search. If it was, fix the explanation prompt. Skip embeddings, reranking and chunking tests: the notes are short, and at most two are used. Reconsider embeddings only if keyword search misses the bar.

## Testing the explanations

### Stage 1 · Collect failures

| Batch | What | Cost |
|---|---|---|
| Warm-up | The 24 explanation runs already [recorded](../qa/evals/practice/live-20261212-07c7159-deepseek-low.replies.json) | Free |
| Main | About 40 new ones after the link is built: linked, searched and no match, across maths, 语文 and English. Include voice follow-ups | Needs an approved budget |
| Later | Real explanations from Phoenix, every week | Free to read |

Use the warm-up to practise taking notes. It predates some of today's instructions and contains no knowledge notes, so it cannot show how good the current explanations are.

1. **Open coding.** You read each explanation and write what is wrong in your own words. No categories and no AI suggestions on screen.
2. **Axial coding.** We group the notes and count each group.
3. **Stop** when two batches of ten in a row bring no new group.

### What past failures already show

You have written three notes on explanations, in [labels.yaml](../qa/evals/practice/labels.yaml):

| Question | Your note, shortened | Old criterion marked “no” |
|---|---|---|
| 11 − ( ) = 3 | Go from 11 to 10 first, then from 10 to 3 | E1 short sentences, E2 step by step |
| 16 − 8 ○ 9 | First show how to work out 16 − 8: split 16 into 10 and 6 | E1 short sentences |
| 5 + 6 | Calculate it, don't count. Split 5 into 1 and 4 | E3 right method |

**All three describe one failure: the explanation does not go through ten.** The old criteria were written before you labelled any output, so they spread it over three labels. That is why rubrics should come second.

This failure was fixed by an instruction (R32), but it is not gone. In the later recording, 2 of 24 runs still miss it, both on 5 + 6. Its rubric, [E-method](plan-tutor-error-analysis.md#e-method), is ready now.

### Stage 2 · Rubrics

Write one detailed rubric per group from stage 1, using real outputs as examples. Then check that we agree on it, as described in [part B](plan-tutor-error-analysis.md#agreeing-with-you).

These are likely groups. They get **no rubric until stage 1 shows them**: ignoring the linked point, naming it without using it, and using the wrong point after a search.

## Questions with a picture (F09)

Explanations receive text only, so a correct mark on a shape question can come with an explanation that never points at the shape. Figures are being built in [T108](plan-figure-history.md), so this waits for it. Then pass a checked description of the figure along with the knowledge point. If the needed edge is cut off, ask for a clearer photo and never invent one. The voice model still never sees the photo.
