# 喵老师 0.6.9

Fixes 6-question printed worksheet photo reading (R88), direct bare-option answers (R89), concise ≤2-sentence interactive explanations (R90), auto-added mistakes with repeat date refresh and fail count (R91), evident talking-mode warnings (R92), 拍照读题 auto-mode & video toggles, and reusable saved custom prompts on parent worksheet pages.

## Schema changes

Migration 7 adds two idempotent tables (`attempt_stats` and `saved_prompts`) without modifying existing columns in `attempts`, preserving backward compatibility with v0.6.8.

## Upgrade

Run the full verification suite (`npm run verify`) and `npm run eval -- reading`. Confirm that the merge matches the verified tree.
Wait for active sessions to end, make an online SQLite backup and retain the 0.6.8 build.
Start the merged build with the existing environment and data. Verify `/api/health`, `/read` (no 关键词 section, auto-mode & video toggles), `/parent/dashboard` (`错 N 次` badge and saved prompts), and `/parent/knowledge` saved prompts without submitting a paid request.

## Rollback

Stop the new listener and restart v0.6.8 with its original assets, configuration and current database (`attempt_stats` and `saved_prompts` are ignored safely by v0.6.8).
Keep the backup separate. A code rollback requires no data restore.
