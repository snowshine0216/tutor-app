# Phase 1 · Verification baseline

[Specification](../../SPEC-agent-trust-loop.md) · [Checklist](../../../tasks/todo-agent-trust-loop.md) · [Tutor](tutor.md) · [Daybook](daybook.md) · [Client probes](clients.md)

## A04 · Comparison window

**2026-12-15 12:00 through 2026-12-17 12:00 Singapore time**, end excluded. This 48-hour window precedes the implementation work and covers active work in both projects. These are local samples, not project lifetime rates. App versions and suite sizes changed during the window.

### Verification latency

Use one observation per local run directory. Select Tutor `qa/runs/*/report.json` by `startedAt` and Daybook `verification/runs/*/verdict.json` by `at` (completion). Require journeys and nonempty steps. Omit filtered or explicitly skipped runs. Count dirty and failed attempts separately. Sum step durations in milliseconds, convert to seconds and take the median over clean passes. Repeated measurements at the same commit count for latency. Exclude grading, waiting for the owner and CI time.

| Observed sample | Tutor | Daybook |
|---|---:|---:|
| Reports retained | 19 | 73 |
| Clean pass / clean fail | 17 / 1 | 48 / 11 |
| Dirty pass / dirty fail | 1 / 0 | 13 / 1 |
| Different revisions among clean passes | 17 | 42 |
| Median seconds, all clean passes | 130.435 | 28.534 |
| Clean passes with final browser case count | 3 with 22 cases | 4 with 21 cases |
| Median seconds, final case count | 129.788 | 39.112 |
| Range in seconds, final case count | 129.519–133.516 | 38.858–39.143 |

For the follow-up, prefer identical checks, risk class and environment. Matching case counts alone does not guarantee identical workloads. Tutor's reference run spent 45.540 seconds in mutation and 73.076 in browser tests. Daybook's separate A02 repeat took 39.213 seconds in steps. It is outside this window. A passing dirty run does not qualify as proof. A failing run alone cannot distinguish a defect from a flaky test.

### Owner effort and escapes

Screened project-scoped Orca user events by observed time and client. Tutor had 22 events (Claude 4, Codex 10, Antigravity 8). Daybook had 30 (15, 10, 5). These are raw denominators, including handoffs and commands. Only the explicitly coded episodes below count as routine interventions. No private prompts or transcripts are needed in the inventory.

| Project | Routine follow-ups observed | Definition and grouping |
|---|---:|---|
| Tutor | 4 | Dec 15 12:16 manual live-result relay. Dec 16 08:47–48 reading coverage reminder and 14:47 dashboard map check. Dec 17 10:12–14 mistake-routing coverage follow-up. |
| Daybook | 2 | Dec 16 09:31–54 skill coverage reminder and Dec 17 09:43 completeness challenge after the initial skill update. |

Group adjacent follow-ups about the same missing proof into one episode. Exclude automatic retries, compaction, new feature requests, planning choices, budget decisions, calibration, approvals and merges. **Deduplication check** · the Daybook Dec 16 15:41 Codex handoff and 19:09 Antigravity continuation share the T17 completion. Count one T17 completion, zero additional interventions for its copied history. The later scheduling complaint is new. Repeated merge instructions for different releases remain distinct authorization decisions.

**Minimum observed escapes** · Tutor has two clear post-fix examples, incomplete reading on a multi-question page (R88) and missed mistake routes after earlier recording work (R93). Daybook has two, a saved range that could not be reopened after scheduling V2 (C7) and incomplete verification coverage after the initial skill report (C8). Count one episode per cited correction, regardless of symptoms. Exclude new minute-level scope and pre-closure independent reviewer findings. These are selected historical lower bounds. Attribution to a particular commit and a population escape rate remain unknown.

**Cost evidence** · Tutor's Dec 17 saved reading and worksheet live evals record ¥0.0206 and ¥0.2382 respectively (`014249-14560be` and `033810-f99aa07` UTC run suffixes). Daybook's `evals/results/2026-12-16-7/report.md` at `e39e28d` reports 612 trials and ¥4.47 including judging as a lower bound because six runs had an unanswered call. These are examples, not total spend. No paid eval was requested for Phase 1.

**Unknown** · Direct owner minutes, comparable closed-task denominators, cost per distinct finding, true flake rates, reviewer-to-check conversion and repeat incidence need prospective collection. Do not infer owner time from chat intervals. For F06 collect the same window length and classifications, record denominators, separate release decisions and compare only like-for-like tasks. Keep sparse comparisons inconclusive.
