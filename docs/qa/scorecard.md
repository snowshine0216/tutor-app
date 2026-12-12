# Coding agent scorecard

**35 of 37 tasks passed on the first recorded verify (94.6%).** 0 unknown.
137 reviewer findings and 0 tagged escapes across 37 tasks with evidence.

| Task | First verify | Revision | Findings | Escapes |
|---|---|---|---:|---:|
| [T38](../../qa/evidence/T38.yaml) `qa` workspace + `npm run verify` report | Pass | `c37e491` | 0 | 0 |
| [T39](../../qa/evidence/T39.yaml) Repo checks runner + C1 C2 C3 C7 | Pass | `3a68553` | 1 | 0 |
| [T40](../../qa/evidence/T40.yaml) Corrections table + C4 C5 C8 | Pass | `03139fb` | 1 | 0 |
| [T41](../../qa/evidence/T41.yaml) One-way-door guards | Pass | `b1ec7af` | 12 | 0 |
| [T42](../../qa/evidence/T42.yaml) Evidence gate `verify:done` | Pass | `049fe82` | 8 | 0 |
| [T42b](../../qa/evidence/T42b.yaml) P1 hardening from the review | Pass | `798e27c` | 1 | 0 |
| [T42c](../../qa/evidence/T42c.yaml) Low-risk auto-merge | Pass | `d0858a4` | 4 | 0 |
| [T42d](../../qa/evidence/T42d.yaml) Parent sign-off for human ACs | Pass | `143231c` | 1 | 0 |
| [T43](../../qa/evidence/T43.yaml) Fake-mode server + synthetic seed | Fail | `f3f14db` | 2 | 0 |
| [T44](../../qa/evidence/T44.yaml) Playwright + `verify-tutor` skill + J1 | Pass | `bed41db` | 7 | 0 |
| [T45](../../qa/evidence/T45.yaml) J2 correct reading, J3 practice + print, J6 语文 help | Pass | `21d0b1d` | 3 | 0 |
| [T46](../../qa/evidence/T46.yaml) J7 settings → next grade, J8 Lab, J9 parent lists | Pass | `8d2df4b` | 1 | 0 |
| [T47](../../qa/evidence/T47.yaml) J4 voice homework check, J5 voice help | Pass | `f134886` | 3 | 0 |
| [T48](../../qa/evidence/T48.yaml) C6 coverage + e2e in `verify` | Fail | `f5ebf84` | 11 | 0 |
| [T48b](../../qa/evidence/T48b.yaml) P2 hardening from the review | Pass | `4d6e501` | 4 | 0 |
| [T49](../../qa/evidence/T49.yaml) Synthetic grading set | Pass | `d25a648` | 1 | 0 |
| [T50](../../qa/evidence/T50.yaml) Eval metrics + compare (pure) | Pass | `6627632` | 4 | 0 |
| [T51](../../qa/evidence/T51.yaml) Eval runner (replay + live) | Pass | `2338f9c` | 2 | 0 |
| [T51b](../../qa/evidence/T51b.yaml) Lab word problems: a row, a label and a mark per step | Pass | `0d34503` | 2 | 0 |
| [T52](../../qa/evidence/T52.yaml) Baselines | Pass | `c61c9fb` | 6 | 0 |
| [T52b](../../qa/evidence/T52b.yaml) Cut-off prompt | Pass | `05ac35d` | 1 | 0 |
| [T52d](../../qa/evidence/T52d.yaml) Grading marks and failed calls | Pass | `4edba91` | 5 | 0 |
| [T53a](../../qa/evidence/T53a.yaml) Practice + explain deterministic checks | Pass | `8cf8437` | 3 | 0 |
| [T53b](../../qa/evidence/T53b.yaml) Rubric judge + calibration | Pass | `220f040` | 3 | 0 |
| [T53c](../../qa/evidence/T53c.yaml) Practice hint never gives the answer | Pass | `b5140d0` | 3 | 0 |
| [T53d](../../qa/evidence/T53d.yaml) Explanations teach the Grade 1 method | Pass | `2fbd8d5` | 2 | 0 |
| [T53e](../../qa/evidence/T53e.yaml) Checkpoint P3 review fixes | Pass | `b1827c8` | 2 | 0 |
| [T54](../../qa/evidence/T54.yaml) Reviewer brief + `review:codex` | Pass | `a26739b` | 33 | 0 |
| [T55](../../qa/evidence/T55.yaml) Mutation testing | Pass | `d3b35f8` | 1 | 0 |
| [T55a](../../qa/evidence/T55a.yaml) Manifests are no task's own files | Pass | `3f12d1f` | 2 | 0 |
| [T55b](../../qa/evidence/T55b.yaml) Mutation gaps in the guard (`qa/src/commands.ts`) | Pass | `097c363` | 3 | 0 |
| [T55c](../../qa/evidence/T55c.yaml) `npm run mutate` inside `npm run verify` | Pass | `772481e` | 0 | 0 |
| [T56](../../qa/evidence/T56.yaml) `verify:selftest` | Pass | `daaaa4e` | 2 | 0 |
| [T56b](../../qa/evidence/T56b.yaml) C4 sees a page called inside pageFor | Pass | `bd255a7` | 3 | 0 |
| [T57](../../qa/evidence/T57.yaml) Dogfood review of the whole branch | Pass | `a2724a7` | 0 | 0 |
| [T58](../../qa/evidence/T58.yaml) Agent scorecard | Pass | `bebb3eb` | 0 | 0 |
| [T59](../../qa/evidence/T59.yaml) Playbook + release | Pass | `5906a26` | 0 | 0 |

## Reading the results

- The [first recorded run](../../qa/evidence/scorecard/first-runs.json) follows task ownership in Git, including unnamed follow-ups. A later retry cannot erase a failure. Missing data stays unknown.
- Each numbered observation counts once per reviewer, including rejected findings. [Attribution](../../qa/evidence/scorecard/history.yaml) assigns each observation to one primary task. Zero means no attributed findings. Review coverage varies.
- Escapes count commits tagged `escape:` per affected task. Zero means no recorded tag. Untagged bugs may exist.
- Only clean runs are attributed automatically. [T48](verification.md#t48-2026-12-11-the-map-is-checked-and-verify-drives-the-app) had a documented test failure before its first commit. The revision shown is the working tree base.
- The [checkpoint reviews](verification.md) contributed 14, 12 and 15 findings. T54 contributed 26 across three rounds, and [T57](T57-triage.md) contributed 70 across six reviews. Overlapping reports count separately.

Regenerate with `npm run scorecard`. See the [QA guide](../../qa/README.md#agent-scorecard) for collection and tagging.
