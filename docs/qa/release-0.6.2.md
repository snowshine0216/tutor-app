# Family server upgrade to 0.6.2

This release fixes three grading mistakes seen on the 语文园地七 photos of 2026-12-14: a ticked pinyin choice marked ✗, an
unlettered 连一连 shown as 连线看不清, and 田字格 boxes whose keys shifted. The [spec](../SPEC-v0.6.2.md) maps each fix to its
tests and ledger rows R64–R68.

## Evidence

- `npm run verify` PASS on the release commit (report in `qa/runs/`, named in the PR).
- Live synthetic eval, 15 sheets × 3 repeats at low effort: Qwen 99.0 % per blank, DeepSeek 99.0 %, 0 silent misreads, 0 wrong
  marks, no guessed cut-off. The 2 blanks not counted are one-blank questions the model named with a part; their readings are
  right. These runs are the new synthetic baselines.
- Not yet seen live: the two original photos (in the ignored `qa/evals/private/grading/`). The smoke test below covers them.

## Before switching

1. Target main. Check the release diff, a clean committed `npm run verify` and the free replay (`npm run eval -- grading`,
   `eval:compare` PASS). Confirm that the merged tree matches the tested commit.
2. Build the merge in its own checkout with Node 24 and locked dependencies. Keep the working 0.6.1 checkout and environment.
   No new credentials are needed.
3. Back up the SQLite database online as for 0.6.1. There is no schema change and no new setting. 设置 keeps grading at
   Qwen low.

## Switch and smoke test

Wait for active sessions to end. Stop only the identified listener and start the new build on 127.0.0.1 port 8787 with the
same environment and data. Check the two 语文园地七 photos again in 检查作业 (≈ ¥0.01 each; the prompt changed, so the cache
does not answer): 叔叔 shū and 奶奶 nǎi ✓, the four 连线 rows marked once each, 前面是东 / 后面是西 / 左 / 右 ✓. Record the
running commit in the local release log.

## Rollback

Stop the new process and restart 0.6.1 with the same configuration. 0.6.2 stores nothing new. `/api/regrade` accepts the
extra `i`, `part` and `options` fields and still works without them; the grading cache key includes the prompt, so 0.6.1 never
reuses a 0.6.2 reply.
