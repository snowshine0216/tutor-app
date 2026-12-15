# Family server upgrade to 0.6.4

This release comes from the parent's report of 2026-12-14. After a photo in 聊一聊, the tutor never answered "yes go on":
her line stayed unfinished and nothing showed. Three live runs could not reproduce it on the server (the voice model always
finished her line and replied). So 0.6.4 makes the failure visible and recoverable instead (R71). The
[spec](../SPEC-v0.6.4.md) maps each change to its tests.

## Evidence

- `npm run verify` PASS on the release commit (report in `qa/runs/`, named in the PR). J18 drives a stalled chat end to end.
- No prompt, grading or database change. No new setting.
- Not yet seen live: a reconnect on the iPad. The smoke test below covers it.

## Before switching

1. Target main. Check the release diff and a clean committed `npm run verify`. Confirm that the merged tree matches the tested commit.
2. Build the merge in its own checkout with Node 24 and locked dependencies. Keep the working 0.6.3 checkout. No new credentials.
3. Back up the SQLite database as for 0.6.3. There is no schema change.

## Switch and smoke test

Wait for active sessions to end. Stop only the identified listener and start the new build on 127.0.0.1 port 8787 with the
same environment and data. In 聊一聊 (a few fen of voice time), give the tutor a photo and talk for a minute. The server
terminal shows `voice session ready`, `voice connected` with a `logid`, and `voice session ended` when you press 结束. No
spoken text appears in those lines. If the chat ever goes quiet after she speaks, the page should say 喵老师没听到 within
about 8 s and carry on about the same photo. If it does, copy the server lines around that time into the ledger row R71.
Record the running commit in the local release log.

## Rollback

Stop the new process and restart 0.6.3 with the same configuration. 0.6.4 stores nothing new.
