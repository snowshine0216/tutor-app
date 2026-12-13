# Parent learning checklist

[Approved plan](plan-parent-learning.md) · 2026-12-13

- [x] Reproduce the broken input limits, missing pagination, unwanted answer history and missing management routes with synthetic data.
- [x] Preserve existing notes, add stable IDs and a separate learning date, validate all three text limits and page filtered results.
- [x] Verify expanding editor, date picker, renaming, refresh, 45 items, and cross-page selections in Chrome.
- [x] Keep help and unanswered work out of assessment history across photo, typed and voice flows.
- [x] Edit answers with calculator checks. Confirm single and bulk removal, refresh statistics and preserve deduplication.
- [x] Connect exact and manually matched topics in both directions. Keep suggestions separate and allow disassociation.
- [x] Generate configurable multi-topic practice, check the required topic count, interactive grading, introductory material and A4 printing.
- [x] Run focused mutation tests plus full repository verification on the committed revision. Review console, screenshots, videos, traces, storage changes and survivors.

## Where to find proof

- The focused logs and red/green regression evidence live under `qa/runs/parent-learning/`.
- The final run uses `qa/runs/<timestamp>-<revision>/report.md` and its adjacent `e2e/` directory.
- The project's standard mutation reports live under `qa/runs/mutation/`.
- The Playwright journeys are tracked under `qa/e2e/journeys/` and mapped in `qa/feature-map.yaml`.

See the [QA evidence index](../qa/evidence/parent-learning.md) for per-flow checks. The run report is authoritative for the tested revision. Deletions hide the selected attempts from history, summaries and linked mistakes while retaining SQLite rows to suppress obsolete homework versions. Legacy records use the local day of their previous update until corrected by a parent.
