# 喵老师 0.6.7

This patch covers photo reading, learning history, voice feedback and staged math guidance (R77–R85).
It uses the existing attempts table. No schema change or new credential is required.
Existing knowledge entries stay in place. Do not repeat the one-time correction of the five December 15 records.

## Evidence

The implementation tree at 240ae9b passed 1,902 tests and 20 browser journeys. Qwen and Doubao passed the
synthetic family story and English card problem on both paths. Independent transcription checked the returned
audio. The tests used synthetic speech and did not exercise a physical iPad microphone. Follow the
[reading eval guide](../../.claude/skills/verify-tutor/reading-eval.md) for future checks.

## Upgrade

1. Confirm the verified release tree matches the merge. Use Node 24, locked dependencies and a separate build.
2. Wait for the parent to authorize switching the family server and for active sessions to finish.
3. Back up SQLite using its online backup API. Keep the previous build and configuration.
4. Start the merged build on the existing loopback address with the same data directory and environment.
5. Check health, the served assets, 学习情况 and 知识库. Watch for connection errors and duplicate records.
   On the next family session, confirm that a meaning request produces only a translation and a request for a
   method produces one hint.

## Rollback

If health, voice or history checks fail, stop the new process and start the previous build with the same
configuration and database. Preserve all new learning records. A code rollback requires no database restore.
