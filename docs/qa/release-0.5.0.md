# Family server upgrade to 0.5.0

This release adds dates, long notes and common mistakes to 知识库, plus answer corrections, removal and topic links. On the review list select topics from one subject, choose 设置练习单, then set the count and optional instructions. Multiple topics and larger sheets use multiple model calls. The [verification index](../../qa/evidence/parent-learning.md) maps each flow to its tests.

## Before switching

1. Target main. Check the release diff, production dependency audit, local worksheet replay and clean committed verification. Confirm that the merged tree matches the tested commit.
2. Build the pinned merge in its own checkout with Node 24 and locked dependencies. Keep the working previous checkout and environment. No new credentials are required.
3. Identify the current listener and private HTTPS proxy. Create an online SQLite backup and copy companion files to a private archive. Check integrity, row digests and file hashes. Rehearse schema 3 → 6 → 3 → 6 on a disposable copy.
4. Existing knowledge entries take the local date of their previous update until corrected. The upgrade adds metadata, link overrides, original homework identities and deletion markers. It retains existing rows. Keep the service private.

## Switch and smoke test

Wait for active sessions to end and recheck the backup. Stop only the identified listener. Start one server from the new checkout on 127.0.0.1 port 8787, using the same environment and data. Verify served files, provider availability, knowledge pagination, history, summary, database integrity and retained records over loopback and private HTTPS. Avoid paid calls. Record the running commit and restart procedure in the local release log.

## Rollback

If the new process cannot start or serve the correct build, stop it, confirm the port is free and restart the previous build with the same configuration. Version 0.4.0 resets the schema marker to 3 and ignores the additional tables. It can show records hidden by 0.5.0. Upgrading again preserves metadata and deletion markers. If integrity or data checks fail, keep both copies and get parent approval before restoring any data.
