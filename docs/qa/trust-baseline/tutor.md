# A01 · Tutor capability inventory

**Snapshot** · Inspected `32a4f01` on 2026-12-17. Saved clean run `qa/runs/20261217-035259-a58a06f` belongs to `a58a06f`, whose tree equals merged `e47062e`. The planning commit adds three documents. The historical run proves its own revision. No historical result grants readiness on a later commit.

## Browser evidence

Owners are the journeys in [the skill index](../../../.claude/skills/verify-tutor/features/README.md) and their specs under `qa/e2e/journeys/`. **Proven** here means the listed offline scenario passed with all mapped steps. Each row's invariant is the expected user outcome in its linked recipe and the [export](../../../qa/feature-map.yaml). Each broader capability remains **partial** for unasserted variants, provider behavior or real devices.

All 18 recipe/spec pairs exist. Grouping by leading journey ID gives 22 passed cases, 84 subfeature entries and 85 named steps with nonempty screenshots. No unmatched spec or result ID. Two J11 cases have no named screenshot steps. AC means a mapped task acceptance criterion. All 16 references resolve within 176 criteria in 37 evidence files. J11–J18 have no exported AC references. This join checks existence only.

| ID | Proven scenario | Subfeatures | Cases / steps | AC references | Declared paths |
|---|---|---:|---:|---|---|
| J1 | Check a math sheet | 4 | 1 / 5 | T44.AC1, T44.AC2, T57.AC3 | `/check`, `/api/grade`, `/api/explain`, `/api/attempts`, `/api/speak` |
| J2 | Correct a reading | 4 | 1 / 3 | T45.AC1, T57.AC3 | `/check`, `/api/grade`, `/api/explain`, `/api/attempts` |
| J3 | Practice from mistakes and print | 5 | 1 / 5 | T45.AC2, T57.AC3 | `/api/attempts`, `/practice`, `/api/practice`, `/api/attempts` |
| J4 | Talk: check homework by voice | 10 | 1 / 6 | T47.AC1 | `/talk`, `/ws/voice`, `/api/grade`, `/api/attempts` |
| J5 | Talk help questions | 3 | 1 / 5 | T47.AC3, T48b.AC6 | `/talk`, `/ws/voice` |
| J6 | 语文 check | 4 | 1 / 4 | T45.AC4 | `/check`, `/api/grade`, `/api/explain`, `/api/speak` |
| J7 | Parent switches the grading model | 3 | 1 / 5 | T46.AC1 | `/parent/settings`, `/api/settings`, `/api/grade`, `/api/usage/calls`, `/parent/trace` |
| J8 | 识别测试 | 3 | 1 / 4 | T46.AC3 | `/parent/lab`, `/api/brain/models`, `/api/lab/run`, `/api/lab/fixtures`, `/api/lab/stats` |
| J9 | Parent lists | 5 | 1 / 7 | T46.AC4 | `/parent/costs`, `/parent/trace`, `/parent/dashboard`, `/api/usage/summary`, `/api/usage/calls`, `/api/usage/facets`, `/api/summary`, `/api/attempts` |
| J10 | 识别测试 word problems | 3 | 1 / 4 | T51b.AC4, T57.AC3 | `/parent/lab`, `/api/lab/run`, `/api/lab/fixtures` |
| J11 | Photo reading and 知识库 | 16 | 3 / 7 | — | `/api/attempts`, `/api/knowledge`, `/read`, `/api/read`, `/api/read/ask`, `/api/read/review`, `/ws/voice`, `/api/settings`, `/parent/dashboard`, `/parent/knowledge`, `/api/knowledge`, `/api/video/status`, `/practice`, `/api/practice` |
| J12 | Selected mistakes | 4 | 2 / 5 | — | `/parent/dashboard`, `/api/attempts`, `/api/summary`, `/api/prompts`, `/api/prompts/:id`, `/practice`, `/api/practice` |
| J13 | Worksheet grading | 3 | 1 / 3 | — | `/check`, `/api/grade`, `/api/attempts` |
| J14 | Answer management | 3 | 1 / 3 | — | `/parent/dashboard`, `/api/attempts`, `/api/summary`, `/api/attempts/:id`, `/api/attempts/delete` |
| J15 | Help questions | 3 | 1 / 3 | — | `/check`, `/practice`, `/api/grade`, `/api/attempts`, `/api/summary`, `/api/practice`, `/api/explain` |
| J17 | Video demos | 4 | 1 / 4 | — | `/parent/settings`, `/api/settings`, `/check`, `/practice`, `/api/video/status`, `/api/video` |
| J16 | Knowledge worksheets | 4 | 2 / 7 | — | `/parent/knowledge`, `/parent/dashboard`, `/api/knowledge`, `/api/knowledge/link`, `/api/attempts`, `/practice`, `/api/practice` |
| J18 | Talk: a silent chat says so and comes back | 3 | 1 / 5 | — | `/talk`, `/ws/voice`, `/api/grade`, `/api/attempts` |

**Missing browser assertions** · C6 checks path names. Across 36 distinct mapped names, all ten navigation tabs and 26 backend paths appear. Twelve additional server paths have documented gaps under “Not driven yet” in the index. Treat these as owned by their backend route modules. Route names alone cannot establish method coverage.

- Video completion and health response contents — `/api/video/:taskId`, `/api/health`.
- Non-math corrections and lab deletion — `/api/regrade`, `/api/lab/fixtures/:id`.
- Cache stats or clearing, connection test, recent usage — `/api/cache`, `/api/speak/cache`, `/api/settings/ping`, `/api/usage/recent`.
- Trace listing, clearing, detail, photo and replay — `/api/trace`, `/api/trace/:id`, `/api/trace/image/:name`, `/api/trace/:id/replay`.

## Corrections and checks

[Ledger](../corrections.md) R1–R94 reconciled against `tests.json` (1,932 passing results). For each semicolon-delimited test reference in column five, count passed rows with equal file and a full name containing the supplied fragment. The deliberately strict diagnostic “each reference matches exactly once” failed on 17 of 195. C5 searches source text, so a green C5 is compatible with this outcome.

| Join result | Count | Interpretation |
|---|---:|---|
| One | 178 | Candidate link, semantic strength unknown |
| Zero | 2 | R14 source tuple expands to `jú = jv2`. R24 format `review #10: allows %s` expands to 11 passing titles. Both have execution evidence under different names. |
| Multiple | 15 | R25 ×20, R37 ×14, R40 ×2, R58 ×3, R59 ×3 and ×2, R60 ×3, R62 ×2, R63 ×3, R70 ×2, R71 ×3, ×2 and ×2, R76 ×4 and ×3. Define membership before enforcement. |

Six direct static references resolve to registered checks. R1 → C4 component rendering, R2 → C3 data isolation, R17 → C1/C2 secret boundaries, R19 → C7 focused tests, R20 → C8 comments. C5 and C6 are cross-cutting checks. The fresh `npm run verify:checks` passed all eight over 490 inputs. No unknown ledger reference kind found.

**Partial model coverage** · The full run passed checks, types, tests, mutation, build and browser steps. It contains no standalone model eval step. Grading (J1/J2/J6), practice (J3/J12), reading (J11/J18) and worksheets (J13/J16) have dedicated evaluators in `qa/src/evals/`. Replay accuracy, live quality and physical iPad behavior remain unknown for this snapshot. Preserve confirmation, calculator authority, first answers and translation before hints as separate invariants. B01–B03 should resolve correction groups and missing task links before tightening closure.
