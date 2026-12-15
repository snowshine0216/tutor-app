# Release 0.6.6 — family upgrade and rollback

0.6.6 = 0.6.5 + T102 (spec `docs/SPEC-v0.6.5.md` D71, tasks `tasks/todo-v0.6.5.md` T102, ledger R76). PR #11 (0.6.5) was merged before
T102 was pushed, so T102 ships on its own.

## What changes

- 拍照读题: each sub-question (1)(2)(3) is its own question. `n` is the position (1…N) and `label` the paper's number ("2(2)"). The card
  shows "第 4 / 7 题 · 纸上第 2(2) 题", the voice says "第 2 题第 2 小题" / "Question 2, part 2", 想看哪一题 accepts "2(2)". Up to 15 questions.
- Only a choose-one answer (one printed option) or calculator maths keeps an answer key. A fill-in, a 连线 or a several-part question is
  explained but never marked, in text and voice. Before this, voice `check_answer` could mark a teacher-right 太阳 wrong against the
  model's 时间 on the 语文 sheet.
- Prompt changes: the read prompt (sub-questions, `label`, `kind`), the reading persona line about `n` / `label`, the `check_answer` text.
  Grading, practice and the database are unchanged. No new setting.

## Evidence

- `npm run verify` PASS on c8424eb (`qa/runs/20261215-041039-c8424eb/report.md`, 1,886 tests, J1–J18); re-run on this branch before merge.
- Live re-read by the parent, ¥0.0094 (`qa/runs/20261215-t102-live-read.json`): PASS. English: 5 choose questions with keys grandfather,
  aunt, bedroom, dining room, aunt. 语文: 7 questions labelled 1 (many), 2(1)–2(3) (fill), 3 (match), 4(1)–4(2) (fill), no keys, each
  sub-question led by its stem. Seen, not fixed: question 3's options hold both 连线 columns, read in printed order, never marked.
- Not yet seen live: a voice "is grandfather right?" on the iPad (smoke test below).

## Switch and smoke test

As for 0.6.5 (`release-0.6.5.md`: back up the SQLite database, build in its own checkout, Node 24, locked dependencies). If 0.6.5 is
not running yet, go straight to 0.6.6 and do both smoke tests. On the iPad, in 拍照读题:

1. The 0.6.5 smoke test on the English family sheet (question 1 read with its options, "grandfather 对吗？", 下一题 to question 5, voice "Is it aunt?").
2. The 语文 第七单元 sheet: after question 1, 下一题 shows "纸上第 2(1) 题", then 2(2), 2(3). On 4(1) type "太阳对吗？": the tutor
   explains and asks how she thought, and does not say right or wrong.

## Rollback

Stop the new process and restart the previous build with the same configuration. 0.6.6 stores nothing new.
