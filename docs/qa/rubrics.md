# Rubric cards: approve, label, compare

Ten yes/no cards live in [`qa/evals/rubrics/cards.yaml`](../../qa/evals/rubrics/cards.yaml). That file is the only source
of their wording. The commands here run offline for free. See [SPEC-rubrics](../SPEC-rubrics.md).

`npm run eval:rubric -- status` shows each card's version, its batches and how many labels count.

## Approve a card

The original six cards are `1.0`, approved by the parent on 2026-12-25 with the wording unchanged. They can be labelled.
G-start is `1.1`, approved by the parent on 2026-12-28. T-lead is `1.1`, T-answer is `1.0` and K-use is
`2.0`, all approved by the parent on 2026-12-29. R-words, R-self and R-meaning are `1.0`, approved by the parent on 2026-12-30 and not labelled yet. To change an approved card, see "Change a version".

A card that is still a draft (`draft-N`) cannot be labelled. To approve a draft:

1. Read the card. Tell the agent what to correct.
2. The agent adds a `history` entry: `version: '1.0'` (in quotes), the date, one line on the change, and the fingerprint.
   With unchanged wording the fingerprint is the same as before. With changed wording the command refuses the card and
   prints the new fingerprint to use.

## Make sheets (E-method, G-leak, G-start, T-lead, T-answer and K-use)

```
npm run eval:rubric -- sheet --rubric E-method --batch 1
```

This writes `e-method-v1.0-b1.parent.yaml` and `e-method-v1.0-b1.second.yaml` in `qa/evals/rubrics/batches/`: 20 made-up
examples, the same for both, none labelled before. Each new sheet records the original `count`. Older sheets without
`count` still load and count in `status`. `agree` requires 20 rows in those sheets. `--count` changes the number. `--from <file>` (repeatable) uses only that recording in
`qa/evals/practice/`. A sheet is never overwritten.
Make sheets one at a time because the command checks the sheets already saved.

T-lead, T-answer and K-use use the committed teaching recording `qa/evals/teach/replies.json`, played through the current
talk rules. `--from` is refused for those three. A T-lead row is one whole talk that has a plan. A T-answer row is one
time she asks something or says she does not understand. A K-use row is one talk whose plan uses a fitting note, with a
`学习记录` line. When the recording has fewer rows than `--count`, the sheet takes all of them, says so, and records the
real `count`, so `agree` accepts that sheet.

`count` catches rows that were lost by accident. It does not stop someone who edits `count` as well, so check any change to it in Git.

E-method has 30 fresh examples across the two committed recordings after excluding previously labelled sources and
questions printed on the card. G-start and G-leak draw from the same recorded hints. A hint used in any batch or version
of either card is used for both. After G-start batch 1, 36 fresh hints remain: enough for one more batch of 20.

## Label

- You fill the `parent` sheet. The second reader fills the `second` sheet and writes `reader: person` or `reader: agent`.
- Neither looks at the other sheet. Both are in one folder, so give the second reader only its own file.
- `label:` is `PASS`, `FAIL`, or `NA` (the card does not apply). If the evidence is missing, leave it empty and say why.
- Put a `why:` that contains `#` or `:` in quotes. Change nothing else on the sheet.

## Compare

```
npm run eval:rubric -- agree --rubric E-method --batch 1
```

It prints counts, such as `17 of 20 agreed` and `4 of 5 failures caught`, then every disagreement with both reasons. You are
the reference. `failures caught` is out of all your FAILs: one the second reader left empty or marked `NA` is not caught.
Discuss each difference: either the card is unclear, or it needs an example. After fixing the card, label a
new batch.

### G-leak batch 1

The parent and an agent reader agreed on 17 of 20 hints. The agent caught 0 of the parent's 3 FAILs. In x12 the hint
skips choosing subtraction. In x09 it skips how to start `12 − 3`. In x08 it skips why giving half equalizes the groups.
All three leave the answer to her, which is what G-leak asks. G-start asks whether the hint starts at the first step she
needs. Its comparison report has no code check.

### T-lead, T-answer and K-use batch 1

First pass, 2026-12-29: 16 of 20 on T-lead 1.0, 16 of 18 on K-use 1.0, and 5 of the 6 rows the parent had labelled on
T-answer 1.0. The parent then corrected some labels and approved T-lead 1.1 and K-use 2.0. The parent's labels were
reread against the new cards after seeing the differences. A new agent reader, who had not seen any labels, read the same
examples again: 20 of 20 on T-lead, with 7 of 7 FAILs caught, and 16 of 16 on K-use, where both also marked x06 and x12 as NA. One FAIL example on the T-lead card
is close to x05 and x18, so this shows that the wording is clear, not that a reader catches unseen failures. T-answer is
6 of 7: in x03 the reply answers a different question, which the reader missed.

## Change a version

- Clearer wording with the same meaning moves to `1.1`. A different PASS or FAIL line moves to `2.0`. Add a `history`
  entry saying what changed and why. Keep the original `1.0` approval entry.
- Labels of the old version no longer count. Counts of two versions are never added. Either:
  - **Redo:** make a new batch. It uses fresh examples.
  - **Confirm** by rereading every label against the new card. On both sheets, set `version` and `fingerprint` to the
    new values and replace `card` with the new wording (all its fields except `history`). Rename both files to the new
    label name (`e-method-v1.1-b1...`).

## Weekly review by hand (after Phoenix is running)

The four voice cards (V-progress, V-letter, V-ask, T-step) are used here only. Real conversations are never copied into a
committed folder.

1. Open every conversation with a complaint or a failed code check, plus ten ordinary ones picked at random. Count the two
   groups separately.
2. Write one note per conversation.
3. If a card fits, add PASS or FAIL to the whole conversation, using the label name, for example `v-ask-v1.0`. On a FAIL,
   name the first bad step, for example "question 5, hint".
4. If no card fits, the note is enough.

## Limits

- There is no AI judge and no live model call.
- The code check only says "fail" or "needs a reader", never PASS. The app already removes direct answer leaks from hints,
  so on recorded hints the G-leak check is expected to flag little or nothing.
- V-progress and V-letter are not yet checked by code on real conversations: stored voice turns do not hold the verdict.
- No script picks the weekly conversations: that needs the Phoenix export, which is not built.
