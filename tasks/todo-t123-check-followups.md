# T123 check follow-ups: todo

Criteria: `tasks/acceptance.yaml` T123.

- [ ] **T123 Four small fixes in the checks** · See `qa/evidence/T123.yaml` for evidence bindings.
  - Accept: NAMES (unit) `readRepoFiles` returns tracked and untracked files with Chinese names and their text alongside an ASCII file. It skips a tracked file deleted in the working tree. EARLYCLOSE (unit) When the stdout reader closes early, `verify:checks` exits 0 for a clean repository and 1 for a repository with findings, with no EPIPE on stderr. Any other stdout error still fails. PARTNAME (unit) The npm stub accepts mutation only with `run -s mutate:part -- <part>` and the exact expected part. The hosted mutation step passes the all-good case for every name in `PART_NAMES`. H1 (human) The parent asked on 2026-12-25 for another small round of fixing after PR #36. The documentation wording is corrected too. Push and PR are included. Merging needs the parent's word for this PR.
