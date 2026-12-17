# 喵老师 0.6.11

Enforces English-only (no Chinese) worksheets, custom parent requirement compliance (including open-ended no-options questions and varied fill-in-the-blank, dialogue, reading, and spelling formats), cross-batch multi-topic diversity, and strips per-question knowledge-concept subtitles across all subjects (R94). No schema, dependency, or configuration changes are required beyond v0.6.10.

## Upgrade

Run the full verification suite (`npm run verify`) and `npm run eval -- worksheets`. Confirm that the merge matches the verified tree.
Wait for active sessions to end, make an online SQLite backup and retain the 0.6.10 build.
Start the merged build with the existing environment and data. Verify `/api/health`, `/practice`, `/parent/knowledge`, and `/parent/dashboard` without submitting a paid request.

## Rollback

Stop the new listener and restart v0.6.10 with its original assets, configuration and current database.
Keep the backup separate. A code rollback requires no data restore.
