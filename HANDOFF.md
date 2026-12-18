# 拍照读题 · Repair handoff

Known F1–F4, F8 and evaluation findings have implemented repairs on `fix/photo-reading-turns`. The prior session stopped before making changes; this continuation reproduced the failures and added regression/evaluation coverage. See [repair evidence and review history](docs/qa/photo-reading-repair-20261218.md).

## Verify closure from the committed candidate

- `qa/runs/latest` names the latest full run. Its `report.json` must match the candidate SHA, be clean and pass every stage; `corrections.json` must have no gaps.
- `qa/runs/photo-reading-independent-final-pass/REVIEW.md` records the fresh read-only final review. Missing, failed or stale evidence means work remains.
- The initial `c1a9ea8` full run failed a stale J11 assertion; independent review also found two residual classes. These failures and the follow-up repairs are retained in the report. Do not treat earlier green unit suites as closure.

## Still unverified

- Affected iPad Safari: talk volume, clipping, audio-session restoration, camera/library selection, same-file retry and tab hide/resume.
- Paid live vision and realtime voice require an approved budget. No paid calls were made.
- Hosted CI, authenticated signed grading, merge and deployment are unproven. No family-server restart occurred.

The [task handoff](tasks/handoff-photo-reading-turns.md) retains scope, ownership and verification commands. The [190256f report](docs/qa/photo-reading-verification-190256f.md) is the historical failure specification, superseded for repair status by the new evidence report.
