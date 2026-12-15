# Family server upgrade to 0.6.5

This release comes from the parent's report of 2026-12-15 (J1, J2). A 语文 sub-question was saved under the wrong stem, and
拍照读题 read only the first question, never read the options, could not check her answer and once went silent. The
[spec](../SPEC-v0.6.5.md) maps each change to its tests; ledger rows R72–R75.

## Evidence

- `npm run verify` PASS on the release commit (report in `qa/runs/`, named in the PR). J11 drives two questions, the options read
  on the tap, 下一题, a code-checked typed answer, voice at the question on screen and 下一题 during a voice chat.
- Prompt changes: the 拍照读题 read (every question, with an answer key the server keeps), its text follow-up, and the reading voice
  persona plus its one tool `check_answer`. No free replay covers them (unit prompt tests do). Grading, practice and the database
  are unchanged. No new setting.
- **Not yet seen live (needs the parent):** one read each of the two original photos, and one voice "is grandfather right?". The
  agent cannot run paid calls (guard G5). The parent runs, about ¥0.10:
  `! ALLOW_SPEND=1 npx tsx ~/Work/agent/tutor-v065/live-read.ts qa/runs/20261215-t96-live-read.json`
  It prints each question with its options and answer key. Check: 5 English questions with answers grandfather, aunt, bedroom,
  dining room, aunt; on the 语文 sheet, 2(1)–2(3) and 4(1)–4(2) appear and 2(2)'s answer is 7 / 竖.
- **Live read, 2026-12-15 (qwen3.8-flash, ¥0.0088, `qa/runs/20261215-t96-live-read.json`):** English PASS: 5 questions, keys
  grandfather, aunt, bedroom, dining room, aunt (7.2 s). 语文 PARTIAL (10.0 s): 4 questions; the sub-questions 2(1)–2(3) and
  4(1)–4(2) are there, but packed as the options of questions 2 and 4, so 下一题 can't step to 2(2). Each multi-blank question
  got one key for its first blank only (2 → 7, 4 → 时间, while the teacher marked 太阳). Code finds no answer in a free-text
  reply to these (no option is named), so no wrong verdict follows; the tutor explains without checking. Fix proposed as T102.
  Voice "is grandfather right?" is still not seen live. Review found the voice path did call it: `check_answer` with "太阳" on
  question 4 was marked wrong against 时间. Fixed in T102 (D71, R76).
- **T102 live re-check (needs the parent, about ¥0.01, cap ¥0.05):** the same command again. Check: English as before with kind
  choose and keys; 语文 7 questions labelled 1, 2(1), 2(2), 2(3), 3, 4(1), 4(2), every 语文 key empty (fill, match or many).
  **Run 2026-12-15 by the parent, ¥0.0094 (`qa/runs/20261215-t102-live-read.json`): PASS.** English 5 × choose with keys grandfather,
  aunt, bedroom, dining room, aunt (7.9 s). 语文 exactly as expected (9.9 s): 1 many, 2(1)–2(3) fill, 3 match, 4(1)–4(2) fill, no keys,
  each sub-question led by its stem. Seen, not fixed: question 3's options hold both 连线 columns (5 characters + 5 radicals), read in
  printed order and never marked.

## Before switching

1. Target main. Check the release diff and a clean committed `npm run verify`. Confirm that the merged tree matches the tested commit.
2. Build the merge in its own checkout with Node 24 and locked dependencies. Keep the working 0.6.4 checkout. No new credentials.
3. Back up the SQLite database as for 0.6.4. There is no schema change.
4. Optional: fix the two 语文 records saved wrong before 0.6.5 with 编辑 or 删除 in 学习情况 (the new grouping applies to new checks).

## Switch and smoke test

Wait for active sessions to end. Stop only the identified listener and start the new build on 127.0.0.1 port 8787 with the
same environment and data. On the iPad, in 拍照读题, photograph the English family sheet:

1. After the knowledge boxes, 学会了，看题目 reads question 1 and its three options aloud. 第 1 / 5 题 shows.
2. Type "grandfather 对吗？": the reply says it is right and why. Type "uncle 对吗？" on question 2: it explains why not, why aunt, and each option.
3. 下一题 reaches question 5; no 下一题 on the last one.
4. 语音追问 on a question, say "Is it aunt?": the tutor answers (a few fen of voice time). If it goes quiet, the page says 喵老师没听到 within
   about 8 s; copy the server's `voice …` lines into R75.

Record the running commit in the local release log.

## Rollback

Stop the new process and restart 0.6.4 with the same configuration. 0.6.5 stores nothing new.
