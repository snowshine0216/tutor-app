# 喵老师 0.6.10

Guarantees every incorrect question across 拍照读题 (including voice answers without tool calls and manual `记为待复习题` clicks) and 练一练 (1st-try misses) saves strictly to 错题库 (`/api/attempts`, `is_right = 0`) and never to 知识库 (`/api/knowledge`), addressing R93. No schema, dependency, or configuration changes are required beyond v0.6.9.

## Upgrade

Run the full verification suite (`npm run verify`) and `prove.sh`. Confirm that the merge matches the verified tree.
Wait for active sessions to end, make an online SQLite backup and retain the 0.6.9 build.
Start the merged build with the existing environment and data. Verify `/api/health`, `/read`, `/practice`, and `/parent/dashboard` without submitting a paid request.

## Rollback

Stop the new listener and restart v0.6.9 with its original assets, configuration and current database.
Keep the backup separate. A code rollback requires no data restore.
