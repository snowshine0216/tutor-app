# SPEC: rubric cards, label sheets and agreement (T129)

Builds the part of [plan B](../tasks/plan-tutor-error-analysis.md) that is free, offline and needs no family data.
Status: written by the agent on 2026-12-25 from plan B, after the parent asked for its implementation. The parent agreed to the scope and the card wording on 2026-12-25.

## 1. Cards

- `qa/evals/rubrics/cards.yaml` is the only source of the rubric wording: E-method, G-leak, V-progress, V-letter, V-ask, T-step, and G-start (section 7). No other card.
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

## 7. T156: the first step, and the T129 gaps

The parent agreed to the plan on 2026-12-27 ([plan](../tasks/plan-finish-first.md)).

**What batch 1 showed.** The parent and an agent reader who saw only its own sheet labelled the same 20 hints. 17 of 20 agreed, 0 of 3
failures caught. None of the parent's three FAILs is about giving the answer away. Each says the hint skips a step she needs
first: which calculation the story asks for (x12), how to start `12-3` (x09), why it is half (x08). G-leak asks about leaks only,
so a careful reader passes all three. One card asks one question, so this needs its own card, not a stricter G-leak.

1. **Both filled-in sheets are committed unchanged** in `qa/evals/rubrics/batches/`. G-leak stays 1.0 with the same wording.
2. **New card `G-start`**, last in `cards.yaml`, scope `single`:
   - question: `Does the hint start at the first step she needs?`
   - pass: `a word problem, 13 birds, 5 fly away: “飞走了，要用加法还是减法？” It starts with choosing the calculation.`
   - pass_borderline: `13 − 5: “把 5 分成 3 和几？先减到 10。” The calculation is already printed, so it can start with the split.`
   - fail: `a word problem, 13 birds, 5 fly away: “把 5 分成 3 和几？先减到 10。” It never says this is 13 − 5.`
   - fail_borderline: `13 − 6 ○ 3 + 5: “先算出两边，再比一比。” The order is right, but it does not say how to start 13 − 6, which crosses ten.`
   - ignore: `warmth, wording, and whether it gives the answer away (that is G-leak).`
   - not_applicable: `she has already answered correctly, or the answer is being revealed after her second miss.`
   - checked_by: `you. Code cannot see a skipped step.`
   A draft cannot be labelled. The parent approved this wording on 2026-12-27, so the card is `1.0`.
3. **Sheets for G-start** use the same recorded hints as G-leak. A hint used in a batch of either card is used for both. There is no code
   check for G-start, and the report says so instead of printing counts.
4. **The hint prompt** (maths only, in both the explain and the practice prompt) gains one shared rule: start at the first step she
   still needs; in a word problem that is what the parts are and whether to add or subtract, before any splitting; with two calculations, how to start the first
   one; when the step is not obvious (half of the difference), ask about the reason first. Still one short question, still never the
   answer. Prompts for 语文 and English stay byte for byte the same. How the model follows it is **not proven** until a paid run: T148
   records hints together with explanations. The practice prompt's example for maths follows the rule too: one story, 5 birds and 3 fly
   away, not `5-3=2，还剩 2 只` but `飞走了，要用加法还是减法？`. The old example skipped the reason for taking half.
   The filter reads English “two” through “twenty” as numbers in questions and hints. It reads “one” as 1 when it gives a quantity,
   as in “one left” or “only one”. References such as “the other one”, “which one”, or “One is 4” give no quantity.
   A number that counts parts, shares, piles or groups in the question gives the structure of the split. It never counts as a
   number the question already shows, whether written as a digit or a word. Examples include 一部分, 另一部分, 两个部分, 2 部分,
   分成两份, 三组, “one part”, “2 parts”, and “two equal piles”. A quantity in a part still counts, as in “groups of 3”.
   In a hint, “Split 10 into two parts” is removed when the answer is 2.
   The filter excuses 两部分, 两个部分, 一部分, or “two parts” next to a choice of addition or subtraction only
   when the question directly asks how many are left and does not mention parts, shares, piles or groups in any form (部分, 份, 堆, 组),
   and the hint does not name an answer or result. The operation choice
   may appear in either order, as in 减法还是加法 or “addition or subtraction”. Each translation is normalised and trimmed
   before checking. Every supplied nonblank translation must qualify, and line breaks within a translation keep it together.
   With no nonblank question, neither the parts nor the steps exception applies.
   A story can mention what is left and still ask how many bags to fill. In that case the hint is removed.
   A question that asks both how many bags can be filled and how many are left can still get a parts hint.
   The filter also excuses 算两步 and 分两步 next to 先算 unless the question asks about steps or how many times, and it excuses 一半 and 哪一步.
   The steps rule covers steps and times, including wording such as “how many more times”. A hint is still removed if it gives the answer
   elsewhere, as in `它的一半是 1 颗` when the answer is 1. When in doubt the filter removes the hint. A lost hint costs less than giving away the answer.
   So a doubtful English “one” counts as 1 in a hint and not in a question. “Which one”, “the other one”, “one by one”, “One is 4” and “One of the cards” are not doubtful.
   English numbers up to one hundred are read whole, so “twenty-two” does not show a 2. A count of parts stays a count when it is described, as in 两等份 or “2 smaller groups”.
5. **T129 gaps.** Each fault below must first be shown to pass the old tests.
   - The "used source" test also asks for one more than is allowed and expects the refusal.
   - A test pins the six approved 1.0 fingerprints, so editing a card and its stored fingerprint by hand fails.
   - A new sheet stores how many examples it was made with (`count`). `agree` refuses a sheet whose rows were removed or repeated, even when both sheets
     were edited alike, and refuses a card copy whose fingerprint is not the sheet's. A sheet without `count` still loads and its labels
     count. The documented "Confirm" way, which leaves an old card copy, must keep working or be redefined in the guide.
   - Tests also catch: a direct `fetch()` or an import over several lines in the rubric code; every voice card, not only V-ask; a verdict in a sheet's header comment; the
     crosses-ten condition of `codeFlags`; reuse of an example from a batch of an older version; the order of examples in a sheet.
   - E-method leaves out a question that is also on its card. `docs/qa/rubrics.md` says how many fresh examples that leaves. The
     choice for G-leak batch 1 must not change.
   - Small: `tasks/plan-tutor-error-analysis.md` no longer says "All are draft v1"; `--from` with a non-JSON file names the file; an empty pool no longer suggests `--count 0`.

| ID | Yes if | Proof |
|---|---|---|
| START | the card G-start loads with the wording above, shares used hints with G-leak and cannot be labelled before approval | unit |
| BATCH | both batch 1 sheets are committed as labelled, load, and give 17 of 20 and 0 of 3 | unit |
| HINT | both maths prompts carry the shared first-step rule, and the 语文 and English prompts are unchanged | unit |
| KEEP | the leak filter keeps hints with the words listed in point 4, and still removes hints that state the answer | unit |
| PIN | hand-edited wording with a matching fingerprint is refused by the pinned fingerprints | unit |
| PAIR | rows removed from or repeated in both sheets, and an edited card copy, are refused, and a sheet without a count still loads | unit |
| FAULT | each listed fault makes a test fail | unit |
| REPLAY | the free practice replay gives the same result as before | eval |
| H1 | the parent agreed to the scope | human |
