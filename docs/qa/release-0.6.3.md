# Family server upgrade to 0.6.3

This release changes only what the voice tutor says (聊一聊 and 拍照读题), from the parent's report of 2026-12-14: reading a
question is just reading it (R69), and numbers inside English text are spoken in English (R70). The
[spec](../SPEC-v0.6.3.md) maps each fix to its tests.

## Evidence

- `npm run verify` PASS on the release commit (report in `qa/runs/`, named in the PR).
- Free grading replay unchanged (Qwen 99.0 %); the grading and practice prompts did not change.
- Not yet seen live: a 聊一聊 conversation. The smoke test below covers it.

## Before switching

1. Target main. Check the release diff and a clean committed `npm run verify`. Confirm that the merged tree matches the tested commit.
2. Build the merge in its own checkout with Node 24 and locked dependencies. Keep the working 0.6.2 checkout. No new credentials.
3. Back up the SQLite database as for 0.6.2. There is no schema change and no new setting.

## Switch and smoke test

Wait for active sessions to end. Stop only the identified listener and start the new build on 127.0.0.1 port 8787 with the
same environment and data. In 聊一聊 (a few fen of voice time), with an English sheet and an English maths sheet:
ask "这题讲的是什么" — the English sheet's question and all options are read in English with no tips; the maths question is read
in English, then said in Chinese in one or two sentences; "8 cards" is heard as "eight cards". Then ask "怎么做" — now a tip comes.
Record the running commit in the local release log.

## Rollback

Stop the new process and restart 0.6.2 with the same configuration. 0.6.3 stores nothing new.
