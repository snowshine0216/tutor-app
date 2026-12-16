# 喵老师 0.6.8

Dashboard worksheet settings and linked accuracy address R86 and R87. No schema, dependency or configuration changes are required.

## Upgrade

Run the full verification suite including J12. Confirm that the merge matches the verified tree.
Wait for active sessions to end, make an online SQLite backup and retain the 0.6.7 build.
Start the merged build with the existing environment and data. Verify health, served assets,
topic links, summary totals and the dashboard settings without submitting a paid request.

## Rollback

Stop the new listener and restart v0.6.7 with its original assets, configuration and current database.
Keep the backup separate. A code rollback requires no data restore.
