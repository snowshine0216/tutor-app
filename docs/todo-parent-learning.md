# Parent learning checklist

[Approved plan](plan-parent-learning.md) · 2026-12-13

- [x] Reproduce the broken input limits, missing pagination, unwanted answer history and missing management routes with synthetic data.
- [x] Preserve existing notes, add stable IDs and a separate learning date, validate all three text limits and page filtered results.
- [ ] Verify expanding editor, date picker, renaming, refresh, 45 items, and cross-page selections in Chrome.
- [ ] Keep help and unanswered work out of assessment history across photo, typed and voice flows.
- [ ] Edit answers with calculator checks. Confirm single and bulk removal, refresh statistics and preserve deduplication.
- [ ] Connect exact and manually matched topics in both directions. Keep suggestions separate and allow disassociation.
- [ ] Generate configurable multi-topic practice, check the required topic count, interactive grading, introductory material and A4 printing.
- [ ] Run focused mutation tests plus full repository verification on the committed revision. Review console, screenshots, videos, traces, storage changes and survivors.

## Where to find proof

- The focused logs and red/green regression evidence live under `qa/runs/parent-learning/`.
- The final run uses `qa/runs/<timestamp>-<revision>/report.md` and its adjacent `e2e/` directory.
- The project's standard mutation reports live under `qa/runs/mutation/`.
- The Playwright journeys are tracked under `qa/e2e/journeys/` and mapped in `qa/feature-map.yaml`.
