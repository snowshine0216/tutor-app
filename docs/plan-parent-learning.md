# Parent learning records and worksheets • approved 2026-12-13

Keep all existing family data. Use the current Simplified Chinese design, real SQLite and calculator. No paid model calls or release in this implementation. Each slice begins with a failing regression test or browser journey.

| Order | Capability | Acceptance and proof |
|---|---|---|
| 1 | Regression fixtures | Reproduce short fields, help recorded as an answer, missing management, and single-topic limitations on the old revision. Use synthetic records only. |
| 2 | Knowledge storage | Migrate existing rows to stable IDs, separate local learning date (default today, backfillable) from update time. Rename without duplication. Test migration, validation, pagination and persistence. |
| 3 | Knowledge editor | 科目, 学习日期, 掌握情况, expanding 知识点、词语或题目 (5000), 熟悉的方法或例子（可选） (10000), 易错点（可选） (5000). Counters, preserve lines and emoji. Expand records. Search, subject/state/date filters and 20 per page sorted by learning date. Retain URL state on refresh and selections across pages. Test 45 records. |
| 4 | Help vs answers | Typed, photo and voice questions, explanations and unanswered items do not count. Explicit knowledge saving stays separate. Preserve confirmed homework and submitted practice. Test attempts and accuracy before and after. |
| 5 | Dashboard | Edit subject, skill, question, student answer, correct answer, result, error type and date with calculator safeguards. Single and bulk delete after count confirmation. Select all on page, preserve mistake practice. Refresh summary, counts and history. Test persistence, cancellation and selection boundaries. |
| 6 | Connections | Match existing and future attempts by subject and exact topic/skill, link generated work by ID. Suggest strong keyword matches for review. Support multiple links, manual changes, removal, and creating knowledge from a question. Show linked topics, methods, pitfalls, practice and navigation on dashboard, counts, accuracy and recent mistakes in knowledge. Do not change mastery. |
| 7 | Worksheet | Same-subject selection. 1–50 questions (default 6), at least one per topic, basic/medium/challenge/progressive, free text, optional pitfalls, prior mistakes and familiar methods. Optional upfront summaries, non-revealing hints and examples on screen and multi-page A4. Keep calculator validation. Test three topics and 12 questions. |
| 8 | Integrated verification | Focused tests per slice, build, typecheck, all tests and verify-tutor on a committed tree. Playwright desktop 1440×900, iPad 820×1180 and mobile 390×844 with real routes and isolated temporary DB. Check console, writes and printed output. Save report, screenshots, traces and video in qa/runs. |

The notebook and attempt history are independent until linking. Worksheet configuration depends on notebook IDs. Verify linked practice submissions after integration. Preserve unrelated plans and existing workflows.
