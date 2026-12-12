# T57 fresh-context review: P3 (a589852..ae3e3ef)

Reviewer: a fresh-context Claude subagent given only `npm run review:codex -- a589852 --head ae3e3ef --prompt-only`
(550 KB), 2026-12-12. Reply verbatim below.

---

## Findings

| # | Severity | Where | Finding | Failure scenario | Test that would catch it |
|---|---|---|---|---|---|
| 1 | P1 | qa/src/evals/compare.ts:54 (`marksFound`) | When the current run has no marks (`silentWrongMarkRate` null/undefined), `marksFound` returns `NONE` — no failure and no warning — even when the baseline has marks. The `silentWrongMarkRise: 0` gate can be passed by a run that measured no marks. | A regression in `qa/src/evals/grading.ts:26` (`readingsOf`) drops `mark` (e.g. `itemStatus` replaced or field renamed); every reading has no mark, `marked = 0`, rate null; `compare` against the DeepSeek baseline (silent wrong marks 1/…) prints PASS with no warning. Same for any pre-T52d `eval.json` passed to `eval:compare`. | `compare(row({ marked: 0, silentWrongMarkRate: null }), row({ silentWrongMarkRate: 0 }), { ...GATES, silentWrongMarkRise: 0 })` must fail (or at least warn "the run has no marks"). |
| 2 | P1 | qa/src/evidence.ts:103 (`evalProblem`) | `eval:` evidence is checked only for existence, commit, clean tree and freshness; nothing reads whether the eval met its gates. qa/README.md defines the `eval` kind as "an eval report that meets the gates against the committed baseline". | A clean-tree `eval.json` whose metrics would FAIL `compareRun`, or a fresh `evidence:log` capture whose last line is `eval:compare FAIL`, proves T52d AC3 ("compare PASS"); verify:done says PROVEN. | evidence.test: a fresh log ending `eval:compare FAIL` (or a clean `eval.json` that fails against the baselines) is a problem for an eval AC. |
| 3 | P2 | shared/src/hint.ts:25 (`signGiven`), :16 (`numberGiven`) | The hint guard that decides what she sees after a wrong try (R30) still lets answers through: (a) a hint naming any other comparison sign is always kept; (b) a number written as a Chinese numeral is never judged; (c) when the answer is also an operand of the question, the answer stated once (not 答案是/填) is kept. | `givesAnswer('不是 >，是 <。', '<')` → false; `givesAnswer('答案是十三。', '13')` → false; `givesAnswer('□ 里是 4。', '4', '8 - □ = 4')` → false. `fixItem` keeps all three hints and she is shown the answer. | hint.test: the three cases above → true. |
| 4 | P2 | qa/src/evals/metrics.ts:50 (`marksOf`) | A wrong mark counts only `truth right` → `shown wrong`. A right answer the app reads as "" and shows as blank is not counted, which is exactly the known DeepSeek failure (T52c, s03: every ○ read as "" at 0.85–1 confidence). | DeepSeek s03: 5 right ○ answers shown blank in 2 of 3 repeats; those 10 do not appear in `wrongMarks`/`silentWrongMarks`, so "3 right answers shown ✗" understates what she sees (depends on how the app renders `blank`; see Questions). | metrics.test: truth `right`, reading `''` with mark `blank` at confidence 0.9 → counted as a silent wrong mark. |
| 5 | P2 | web/src/lab/LabTables.tsx:52, :65 | `scoreOf(col, r.key)` looks up the score by the label's item key (`pairItems` keys = `itemKeys(truth)`), but the row key comes from each column's own numbering. Since T52 pairs by question text first, they can refer to different items. | Label numbered 1,1,1 (as in the items.test T52 case), a model column numbered 1,2,3: scoring pairs them correctly, but the table shows the 标准答案 and the ✗ under row key `1.2` while that column's row `2` shows "—"/no mark; the parent sees ✗ next to readings that scored right. | view/LabTables test: a column numbered differently from the label shows each standard answer and mark on the row of the reading it was paired with. |
| 6 | P2 | qa/src/evals/baseline.ts:61, :71 (`SAME_READINGS`, `withMarks`) | "A replay that reads exactly as it did" is checked only through aggregate counts (runs, failed, blanks, correct, silentMisreads, guessedSkipped), not the readings themselves. | A replay of different replies with the same totals (one misread moved from s03 to s10) is accepted, and its marks are written into the live baseline. | baseline.test: a replay with equal totals but a different reading on one item is refused. |
| 7 | P2 | qa/src/merge.ts:61 (`NAMED_TASKS`) | A task id must be followed by whitespace, a comma or end of subject. `feat(qa): T60: guard`, `docs(qa): T52/T52b logs` and `feat(qa):T60 x` name no task. | The commit falls into the previous task's window as an "unnamed follow-up" (QD13), staling that task's logs; merge:safe judges the PR without T60 (see Questions). | merge.test: `tasksIn(['feat(qa): T60: guard', 'docs(qa): T52/T52b logs'])` → `['T60', 'T52', 'T52b']` (or refuse loudly). |
| 8 | P2 | qa/src/evidence.ts:75 (`journeyProblem`), :70 | A step is matched with `name.includes(step)`, so a vague ref passes; and with no report the function returns `null`. | `journey: J4 :: 4` or `journey: J4 :: -` matches any step of J4, proving a ui AC by a step it does not name. | evidence.test: `journey: J4 :: 4` is refused; only an exact step name or `video` is accepted. |
| 9 | P2 | qa/evidence/T47.yaml AC4 vs qa/e2e/journeys/j5-talk-help.spec.ts (step 5) | T47 AC4 still says "no attempt is saved; … fails at step 3", but J5 now checks a sheet first and expects exactly 4 saved attempts, with the red check at step 5 (5 rows). | A reader trusts an AC the current journey contradicts; the cited log (withheld) was re-captured on the new J5, so it cannot show "no attempt is saved". | — |
| 10 | P2 | qa/src/evidence.ts:33 (`HARNESS`) | `qa/evals/` is not harness: a task can change the eval's ground truth (`make-set.py`, `synthetic/*.truth.json`) or `make-ten.ts` needs… without a human AC, as long as the generator still reproduces the bytes. docs/qa/verification.md admits this as a residual and leaves it. | An agent flips a truth `mark`/`answer` in make-set.py and regenerates; the determinism test passes, no human AC is required, and `compare` measures against moved goalposts. | evidence.test: a task touching `qa/evals/grading/make-set.py` or `qa/evals/grading/synthetic/` needs a human AC. |

## Tests that would pass with a wrong implementation

- `qa/src/evals/grading.test.ts :: T52d: each reading keeps the mark she sees, after the calculator` — passes if `readingsOf` copies `c.truth.items[i].mark` (the `EvalCase` carries the truth); also passes if it uses the raw calculator verdict ignoring `itemStatus`'s confirm handling, since every confidence in the test is 0.95.
- `qa/src/evals/metrics.test.ts :: a right answer marked wrong is a wrong mark` — passes if `silentWrongMarkRate` divides by `blanks` instead of `marked` (both 5 in the test); passes if blank marks on right answers are ignored (finding 4).
- `qa/src/evals/compare.test.ts :: T52d: silent wrong marks may not rise` — passes with finding 1's bug; no case has a current run without marks against a baseline with marks.
- `qa/src/evals/compare.test.ts :: T52d (P3 review #8): failed calls may not rise` — passes if raw counts are compared (`now.failed - base.failed > gate`), since `runs` is 10 on both sides.
- `qa/src/evals/baseline.test.ts :: refuses a replay that read differently` — passes if `withMarks` compares only `correct` (the doctored replay also changes `correct`).
- `qa/src/evals/baseline.test.ts :: a live run widens the silent-wrong-mark gate` — passes if the marks band is not divided by √repeats (full band 0.5: a +0.2 rise still passes live and still fails on replay).
- `shared/src/hint.test.ts :: a comparison sign counts only when the hint names that sign alone` — passes with the "any other sign present → safe" shortcut that keeps "不是 >，是 <".
- `qa/src/evidence.test.ts :: P3 review #1: eval evidence is a fresh eval log or eval.json` — passes even though a fresh log or `eval.json` showing FAIL proves the AC (finding 2).
- `qa/src/evidence.test.ts :: refuses a journey that failed or did not run, and a step it does not have` — passes with substring step matching (`9 nothing` is absent, but `4` alone would be accepted; finding 8).
- `backend/src/brain/prompts.test.ts :: T53d: an explanation that crosses ten teaches` — passes if the 凑十/破十 text is present while another line of the same prompt contradicts it (e.g. the old "数一数" example); it asserts strings, not behaviour (the eval `make-ten` is the only behavioural check).

## ACs not shown by the evidence

- T52d AC3: the only proof is `qa/evidence/logs/T52d-marks-replay.txt` (withheld), and the gate never checks that the log shows PASS (finding 2); the second ref is a baseline file (recorded data).
- T47 AC4: the AC text ("no attempt is saved", red at step 3) no longer matches J5, which saves 4 attempts and is red at step 5; log withheld.
- T52 AC3/AC4/AC6, T52b AC2, T53b AC4, T53c AC5, T53d AC3/AC4, T53e AC5: each rests on a withheld log, with no check that its content meets the gate; I cannot confirm the stated numbers (make-ten 2 of 24, 0 of 504 hints, PASS/FAIL replays).
- All unit ACs: the verify report is PASS at ee8889a, not at the reviewed head ae3e3ef; "passed in the same verify run" was not shown for the code under review.

## Questions

- How does the app show a right answer the model read as "" (`itemStatus` → `blank`)? If she sees ✗ or "没写", finding 4 is a P1 gap in the marks metric.
- Does `judgeMerge` refuse a PR in which some commits name no task (finding 7)? Needs `qa/src/merge.ts` `judgeMerge`/`merge-safe.ts`.
- Does verify:done fail earlier when there is no report at HEAD (making `journeyProblem`'s `!report → null` unreachable)? Needs `judge` in `qa/src/evidence.ts` beyond the hunk.
- Does the S4 pre-commit rule cover `qa/evals/grading/synthetic/*.truth.json`, `qa/evals/grading/make-set.py` and `qa/evals/practice/labels.yaml` (the parent's labels)? Needs `pathFinding`/S4 in `qa/src/guard.ts`.
- `silentMisreadRate` now divides by the blanks of calls that answered, but `withMarks` keeps the baseline's old rate; do the withheld baselines have `failed > 0` (rate computed on the old denominator → inconsistent gate comparisons)?
- What changed between ee8889a (verified) and ae3e3ef (reviewed)?

Verdict: FIX FIRST — two gates can be passed without the work (silent-wrong-mark gate vacuous on a run with no marks; `eval:` evidence never checked for a passing result), plus several P2 hint/Lab defects.
