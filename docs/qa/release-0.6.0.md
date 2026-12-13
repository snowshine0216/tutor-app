# Family server upgrade to 0.6.0

This release fixes bilingual answers (大小 = size), makes 聊一聊 read the photo's knowledge boxes and options, keeps English questions in English, and adds the 视频小演示 setting. The [spec](../SPEC-v0.6.md) maps each fix to its tests and ledger rows R48–R54.

## Before switching

1. Target main. Check the release diff, a clean committed `npm run verify`, and the free replays (`npm run eval -- grading`, `npm run eval -- worksheets` once its replies are committed). Confirm that the merged tree matches the tested commit.
2. Build the merge in its own checkout with Node 24 and locked dependencies. Keep the working previous checkout and environment. No new credentials are needed. Video still needs `HAPPY_WAN_API_KEY` and a Beijing `HAPPY_WAN_WORKSPACE_ID`.
3. Back up the SQLite database online as for 0.5.0. There is no schema change: the new `videoDemos` setting is read with its default (off) when absent.

## Switch and smoke test

Wait for active sessions to end. Stop only the identified listener and start the new build on 127.0.0.1 port 8787 with the same environment and data. Check that 设置 shows 视频小演示 off and that no 视频小演示 button appears until it is turned on. Avoid paid calls. Record the running commit in the local release log.

## Rollback

Stop the new process and restart 0.5.0 with the same configuration. 0.5.0 ignores the `videoDemos` setting. Cached grading replies from 0.6.0 carry `accepted_answers`, `options` and `notes`, but the cache key includes the prompt, so 0.5.0 never reuses them.
