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
- Make sheets one at a time because the command checks the sheets already saved.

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

   A lead that states a result standing directly before the answer’s number removes the hint, whatever follows, and an
   asking word after the number does not save it. An operation after the number is an operand only when a second operand
   follows it. When a hint names the answer’s number, the filter keeps it only if every mention is an operand of a calculation or a
   splitting step, and the hint names that number no more often than the question shows it. An operand is the number an
   operation acts on or with: 去掉, 拿走, 减, 减去, 加, 加上, 往前数, 往后数, 往回数, 分成 a part count, “10减9”, “9 加 几”,
   “take away 2”, “subtract 2”, “minus 9”, “add 2”, “count back 2 from 4”, “split 8 into 6 and how many”,
   “into two equal parts”, and 把 a number 加上去, 加进去, 拿走, 去掉, 划掉 or 减掉. The list is short on purpose: a mention that is not in an operand position is removed, even when
   the question shows the same number. A clause that gives a result, such as “减 2 剩 2”, “4 除以 2 是 2” or
   “2 + 2 = 4, so each child: 2”, has a mention outside an operand position, so the hint goes. “加起来 2 个”,
   “减完 2 个”, “分成两份，每份 2 个”, “add up to two” and “4 minus 2 leaves 2” give the answer away.
   The rule reads digits and number words in both languages. English numbers up to one hundred are read whole.
   A doubtful “one” counts in a hint only. References like “which one” and methods like “one by one” give no quantity.
   An operand mention still gives the answer away when a later number in the same sentence finishes that calculation.
   The later number is kept only when it is itself an operand of a step (“then add the 4 ones”, “再把个位的4加上去”),
   or is the start that a step counts or takes from (“count back 2 from 4”, “take 2 from 4”), or the sentence asks
   before it (几, 多少, □, how many, what). The same holds for a number before the operand that is stated as the result
   (“5 is 3 plus 2”, “5 = 3 + 2”). A colon, a dash or an arrow does not end the sentence. A dash with a number after it
   is a minus, and “start at N” is a start like “from N”. A short later sentence that states a number, with no ask and no
   operation, also finishes the step (“Add 2. What do you get? 5.”).
   A sentence that names the answer and two other numbers that make a true a + b = c or a − b = c gives the answer away,
   in any order and even when the sentence asks. Two mentions of the same number count twice (`2 + 2 = 4`); one mention is never used twice (`从 4 里拿走 2`).
   Quotation marks hide a mention only when the question asks to write or read a number and the quoted text is only that number word, exactly as the question writes it.
   答案, 得数, 结果 or answer before that quoted word, followed by nothing, 是, 为 or a colon, still states the result, so `答案“十七”` and `answer: “seventeen”` go.
   In every other case marks such as “” 「」 『』 《》 "" '' ** and brackets separate adjacent tokens and leave mentions visible, so `答案：“两个”` and `Each child gets “two”.` go.
   A run of ● counts as its number, so a hint that shows the answer's dots outside a step goes too.
   When the question shows the answer's number in another role (2 个小朋友), an instruction such as 再加 2 个 can still pass,
   because code cannot tell the roles apart; the prompt rule and the G-leak labels cover that.
   Zero, 零 and 〇 name 0, and 第 N is a mention unless it numbers a step, question, row, column, rank, page or 个问题.
   The end of count on to, count up to or 数到 is a result, not an operand. After a start (“Start at 5 and count on to 10”, “从5数到10，数了几下？”) the hint stays;
   after an added number (“Add 5 and count on to 10”) it goes, because 5 is what she must find.
   Every, each or 每 before the number in the same clause, and an operand followed by 就是答案, 是答案, 就对了, is the answer or is right, give the answer away.

   A number that counts parts, shares, piles or groups (部分, 份, 堆, 组) in the question describes the split and does not
   show the answer. A short description can come between the number and the noun, as in “two equal-sized groups”, up to the
   next number or sentence end.

   A hint can ask about 两部分, 两个部分, 一部分 or “two parts” alongside a choice of addition or subtraction when each
   nonblank translation directly asks how many are left and mentions no parts, shares, piles or groups. 算两步 and 分两步
   can guide the learner alongside 先算 when the question mentions no steps or repetitions in either language.
   Both exceptions need a question. 一半, 哪一步 and 一共 can guide the learner without giving a number.
   When in doubt, remove the hint. A lost hint costs less than giving the answer away.

   **What the filter promises** (the parent's decision, 2026-12-28). It keeps every rejection from the filter before this task (`85aaaee6`)
   for answers other than plain numbers, including its whitespace handling. For plain numbers it keeps the earlier explicit
   answer rule and applies the operand and mention rules above. No list of words covers every sentence a model can write, so a wording outside
   the list is not a fault of the filter: the prompt rule and the parent's G-leak labels cover it, and a wording seen in a real hint is added to the list.

   **Last round** (the parent's decision, 2026-12-29). T156 merges without further fixes. The forms listed above and the committed tests decide KEEP.
   Any other problem a review finds, including a wording the earlier filter removed, does not fail a criterion of T156: the review reports it with exact steps,
   and it becomes a follow-up in `tasks/todo-hint-first-step.md`, fixed after the finish-first tasks are done.
5. **T129 gaps.** Each fault below must first be shown to pass the old tests.
   - The "used source" test also asks for one more than is allowed and expects the refusal.
   - A test pins the six approved 1.0 fingerprints, so editing a card and its stored fingerprint by hand fails.
   - A new sheet stores how many examples it was made with (`count`). `agree` refuses a sheet whose rows were removed or repeated, even when both sheets
     were edited alike, and refuses a card copy whose fingerprint is not the sheet's. A sheet without `count` still loads and its labels
     count in `status`. For `agree`, its original count is 20. The documented "Confirm" way, which leaves an old card copy, must keep working or be redefined in the guide.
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
| KEEP | the leak filter removes every hint that the filter before this task removed because it states the answer, and every form listed in point 4, and keeps the good hints listed there; other wordings are covered by the prompt and the G-leak labels | unit |
| PIN | hand-edited wording with a matching fingerprint is refused by the pinned fingerprints | unit |
| PAIR | rows removed from or repeated in both sheets, and an edited card copy, are refused, and a sheet without a count still loads | unit |
| FAULT | each listed fault makes a test fail | unit |
| REPLAY | the free practice replay gives the same result as before | eval |
| H1 | the parent agreed to the scope | human |

## 8. T154: G-start 1.1

On G-start 1.0 batch 1, the readers agreed on 15 of 20 hints. Only the parent marked x01, x18 and x20 FAIL. Only the
second reader marked x11 and x14 FAIL. Both filled-in sheets are in `qa/evals/rubrics/batches/`.

The parent approved this wording on 2026-12-28.

- question: Does the hint start at the first step she needs? In a word problem that is whole or part. When a calculation crosses ten it is getting to 10. On a clock at half past it is which number the hour hand has already passed.
- pass: a word problem, 13 birds, 5 fly away: “求剩下的，是求整体还是求部分？” It starts with whole or part.
- pass_borderline: the same problem: “飞走了，要用加法还是减法？” It skips the words whole and part, but she still chooses the calculation herself.
- fail: 吃了 2 个，还剩 5 个，原来有几个: “还剩的加上吃掉的，就是原来的；先算 5 加 2。” It tells her the calculation and never asks whole or part. (x01)
- fail_borderline: 17 − □ = 8: “8 加几才是 17？” A true question, but it does not go through 10 first. (x18)
- `ignore`, `not_applicable` and `checked_by` retain the wording in section 7.

The parent can make a fresh pair of 20 sheets with `npm run eval:rubric -- sheet --rubric G-start --batch 1`.
The command skips hints already used for G-start or G-leak.

| ID | Yes if | Proof |
|---|---|---|
| CARD | G-start loads with the approved 1.1 wording and pinned fingerprint, and retains its 1.0 history | unit |
| BATCH | both filled-in G-start 1.0 sheets load and give 15 of 20 agreed with the five disagreements above | unit |
| KEEP10 | 1.0 labels stay with 1.0 and the 1.1 pair uses fresh hints | unit |
| H1 | the parent approved the wording on 2026-12-28 | human |
