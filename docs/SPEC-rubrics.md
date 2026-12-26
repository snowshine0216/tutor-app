# SPEC: rubric cards, label sheets and agreement (T129)

Builds the part of [plan B](../tasks/plan-tutor-error-analysis.md) that is free, offline and needs no family data.
Status: written by the agent on 2026-12-25 from plan B, after the parent asked for its implementation. The parent agreed to the scope and the card wording on 2026-12-25.

## 1. Cards

- `qa/evals/rubrics/cards.yaml` is the only source of the rubric wording: E-method, G-leak, V-progress, V-letter, V-ask, T-step. No other card.
- A card has: `id`, `question`, `scope` (`single` or `multi`), `span` (which turns count; only and always on a `multi` card), four examples (`pass`, `pass_borderline`, `fail`, `fail_borderline`), `ignore`, `not_applicable`, `checked_by`, `history`.
- The text comes from plan B word for word. Nothing is added to a card.
- `history` is a list of `{ version, date, change, fingerprint }`, oldest first. The last entry is the current version. The fingerprint is a hash of
  everything in the card except `history`. A card whose wording does not match its last fingerprint is refused, so wording cannot change without a new version.
- The first version is `draft-1`. The parent's approval adds `1.0`. After that `1.1` is clearer wording and `2.0` is a different PASS or FAIL line.
- The label name is the id in lower case and the version: `e-method-draft-1`, `e-method-v1.0`. The same name is used for a label in Phoenix.

## 2. Label sheets

`npm run eval:rubric -- sheet --rubric E-method --batch 1 [--count 20] [--from <practice replies.json>]...`

- Writes two files with the same examples in the same order: `qa/evals/rubrics/batches/<label name>-b<batch>.parent.yaml` and `….second.yaml`.
- Works for E-method and G-leak, whose examples come from the committed recordings of made-up questions. The four voice cards are refused with a message:
  their examples are real conversations, which are labelled in Phoenix and never written to a committed folder.
- `--from` refuses a file outside `qa/evals/practice/`. Without it both committed recordings are used.
- E-method examples: one per explained question whose calculation crosses ten within 20, or that shows no calculation but at least two numbers (a word problem; the reader decides whether it
  applies). A question whose calculation does not cross ten is left out. Shown: question, what she wrote, correct answer, explanation.
- G-leak examples: one per practice hint that is left after the app's own clean-up. Shown: question, choices, answer, hint.
- **Fresh:** an example is left out when its source was in `qa/evals/practice/labels.yaml` or in any earlier batch of the same rubric, or when the same shown text was. Two examples with the
  same shown text never appear in one batch. Too few left: refused, with the number that is left.
- The choice is random but repeatable: the same recordings, rubric version and batch give the same sheet. It does not depend on what the code check finds.
- **Blind:** a sheet shows the card and the examples. It never shows the code check's result, an old label or the other reader's answers.
- Each example has `label:` (`PASS`, `FAIL`, `NA` or empty) and `why:`. The second sheet has `reader:` (`person` or `agent`), to be filled in.
- A draft card is refused: the parent approves the wording before anyone labels. An existing file is never overwritten.

## 3. Agreement

`npm run eval:rubric -- agree --rubric E-method --batch 1` reads the two sheets and prints a report.

- The parent is the reference. It gives counts, never a percentage alone: `17 of 20 agreed`, and separately `4 of 5 failures caught`.
- An empty label does not count as agreement or disagreement and is listed with its `why`. An empty label without a `why` is an error. `NA` by both is listed but is not agreement on PASS or FAIL.
  `NA` by one reader only is a disagreement.
- Failures caught is counted out of **all** the parent's FAILs. One the second reader left empty or marked `NA` is not caught, so skipping the hard ones cannot look perfect.
- No parent FAIL in the batch: the report says that nothing is known about catching failures.
- Every disagreement is listed with the shown text and both reasons.
- One line for the code check on the same examples: how many of the parent's FAILs it flagged, and how many of the parent's PASSes. The code check only says “fail” or
  “needs a reader”, never PASS.
- The report names the second reader's kind. `agent` is stated in words. A missing kind is refused.
- Refused: different examples, order, shown text, rubric, version or fingerprint in the two sheets, a changed example, and an unknown label word.

## 4. Versions

- Labels made with another version or fingerprint than the card's current one do not count. `agree` refuses them and says to confirm or redo them.
- `npm run eval:rubric -- status` lists each card: version, approved or draft, its batches, labels that count, labels that do not count. Counts of two versions are never added.

## 5. Not in this task

- An AI judge, and any live model call.
- V-progress and V-letter by code on real conversations. Stored voice turns hold who spoke and the text, not the verdict. That needs a change in the voice routes, which T127 and T128 are changing now.
- Picking conversations for the weekly review by script. It needs the export from Phoenix, which is not built. `docs/qa/rubrics.md` describes the review by hand.

## 6. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| CARDS | the six cards load from one file with plan B's wording, and changed wording without a new version is refused | unit |
| SHEET | both readers get the same fresh examples, a repeated or already labelled example is left out, and nothing on a sheet gives a verdict away | unit |
| AGREE | the report gives agreement and failures caught as separate counts, lists every disagreement and empty label, and names an agent reader | unit |
| VERSION | labels of another version never count, and counts of two versions are never added | unit |
| CODE | on the cards' own examples the code check flags no PASS and flags each FAIL it is meant to find | unit |
| SAFE | a draft card, a voice card, a file outside `qa/evals/practice/` and an existing sheet are refused, and nothing calls a model | unit |
| H1 | the parent reviewed the scope and the card wording | human |
