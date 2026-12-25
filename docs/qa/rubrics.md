# Rubric cards: approve, label, compare

Six yes/no cards live in [`qa/evals/rubrics/cards.yaml`](../../qa/evals/rubrics/cards.yaml). That file is the only copy of
the wording. Nothing here calls a model or costs money. Spec: [SPEC-rubrics](../SPEC-rubrics.md).

`npm run eval:rubric -- status` shows each card's version, its batches and how many labels count.

## Approve a card

All six cards are `1.0`, approved by the parent on 2026-12-25 with the wording unchanged. They can be labelled.
To change a `1.0` card, see "Change a version".

A card that is still a draft (`draft-N`) cannot be labelled. To approve a draft:

1. Read the card. Tell the agent what to correct.
2. The agent adds a `history` entry: `version: '1.0'` (in quotes), the date, one line on the change, and the fingerprint.
   With unchanged wording the fingerprint is the same as before. With changed wording the command refuses the card and
   prints the new fingerprint to use.

## Make sheets (E-method and G-leak)

```
npm run eval:rubric -- sheet --rubric E-method --batch 1
```

This writes `e-method-v1.0-b1.parent.yaml` and `e-method-v1.0-b1.second.yaml` in `qa/evals/rubrics/batches/`: 20 made-up
examples, the same for both, none labelled before. `--count` changes the number. `--from <file>` (repeatable) uses only
that recording in `qa/evals/practice/`. A sheet is never overwritten.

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

## Change a version

- Clearer wording, same meaning: `1.1`. A different PASS or FAIL line: `2.0`. Add one `history` line saying what and why.
- Labels of the old version no longer count. Counts of two versions are never added. Either:
  - **Redo:** make a new batch. It uses fresh examples.
  - **Confirm:** reread every label against the new card. Then, on both sheets, set `version` and `fingerprint` to the new
    values and rename the files to the new label name (`e-method-v1.1-b1...`). The card copy on the sheet stays old.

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
