# Family server upgrade to 0.6.1

This release makes 聊一聊 and 拍照读题 teach the page's knowledge boxes first, explains every option after a miss, starts a
clean conversation for each photo in 聊一聊, and treats a spoken option as her answer. The [spec](../SPEC-v0.6.1.md) maps each
fix to its tests and ledger rows R58–R63.

## Before switching

1. Target main. Check the release diff, a clean committed `npm run verify`, and the free replays (`npm run eval -- grading`,
   `npm run eval -- practice`). Confirm that the merged tree matches the tested commit.
2. Build the merge in its own checkout with Node 24 and locked dependencies. Keep the working 0.6.0 checkout and environment.
   No new credentials are needed.
3. Back up the SQLite database online as for 0.6.0. There is no schema change and no new setting. 设置 keeps grading at
   Qwen low.

## Switch and smoke test

Wait for active sessions to end. Stop only the identified listener and start the new build on 127.0.0.1 port 8787 with the
same environment and data. Open 聊一聊 and 拍照读题 once without paid calls to see that they load. The parent's live try of
F4–F7 (knowledge boxes first, every option explained, a new photo starts a new chat, a spoken option is an answer) follows.
Record the running commit in the local release log.

## Rollback

Stop the new process and restart 0.6.0 with the same configuration. 0.6.1 stores nothing new: 拍照读题's `points` are
returned to the page only, and the cache key includes the prompt, so 0.6.0 never reuses a 0.6.1 reply.
