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

The six cards below are approved at version 1.0. Label PASS or FAIL. If the evidence is missing, leave the label off and say why. How to approve and label: [rubrics guide](../docs/qa/rubrics.md).

### E-method

Wording: card `E-method` in [cards.yaml](../qa/evals/rubrics/cards.yaml).

### G-leak

Wording: card `G-leak` in [cards.yaml](../qa/evals/rubrics/cards.yaml).

### V-progress

Wording: card `V-progress` in [cards.yaml](../qa/evals/rubrics/cards.yaml).

### V-letter

Wording: card `V-letter` in [cards.yaml](../qa/evals/rubrics/cards.yaml).

### V-ask

Wording: card `V-ask` in [cards.yaml](../qa/evals/rubrics/cards.yaml).

### T-step

Wording: card `T-step` in [cards.yaml](../qa/evals/rubrics/cards.yaml).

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
