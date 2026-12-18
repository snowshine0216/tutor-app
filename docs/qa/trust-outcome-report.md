# Trust loop audit repairs · 2026-12-18

[Baseline](trust-baseline/README.md) · [Independent pilot matrix](trust-pilot-report.md) · [Progress](../../tasks/todo-agent-trust-loop.md)

The audit reproduced lost writes, private marker retention, false passes and missing runtime connections. The original completion report described helper tests as production coverage. This update separates executed synthetic evidence, independent review and operational outcomes.

## Repaired paths

| Area | Executed evidence | Still outside the result |
|---|---|---|
| Daybook storage | Default 18-second paused-writer reproduction retained A and B. Three writers, abrupt process death, a timed-out contender and malformed nested records have permanent tests. | All writers need the new OS-backed mutex on local disk. Stop older writers before upgrading. No live migration was run. |
| Daybook grading | Clean `590fc69` verification `20261218T000326Z` passed 754 tests, 16 correction links and 21 browser journeys with 278 checks. All 14 mutations failed their named assertion after passing clean controls. | Synthetic signed gate controls passed. The previous real signature was correctly rejected on this revision. A fresh authorized signed grade is outstanding. |
| Global workflow | `7f02f2a` includes the previously untracked shared contract, skills, scripts and tests. A clean clone passed 26 tests. Doctor and dry-run bootstrap checked Tutor, Daybook and the pilot without proposing duplicate records. | CLI behavior tested only in synthetic projects with Claude and Codex. Unqualified clients remain unproven. |
| Python pilot | All 12 local control decisions matched. Two discovery probes and four independent controls per client matched their expected results. | Signed project grades, release approval and production deployment are separate decisions. |
| Tutor voice | Clean `a11a13e` run `20261217-235133-a11a13e` passed 2,031 tests, 25 browser cases and 114 corrections with 278 case memberships. R113 and R114 cover runtime capture and fixture execution. | Offline fake provider. No claims about a physical device, network, ordered delivery or new live model behavior. |

## Runtime incident evidence

Tutor's voice route now supplies a local sink to the actual relay. Only a timed-out turn writes metadata. Cancelled audio remains a typed event without its bytes or transcript. `TUTOR_VOICE_TRACE=0` disables capture. [The relay test](../../backend/src/voice/incident-path.test.ts) checks capture, recovery with storage intact, reloading, deduplication and a failing transition. The backend suite discovers reviewed JSON in `qa/fixtures/voice-incidents/`.

Daybook's real arrange and gateway test uses a synthetic provider, appends a validator outcome and exercises the folded trace through `trace:to-test`. Typed fields and synthetic identifiers replace free prose. The original nested marker and unmapped ID cases no longer pass through. Both direct and linked protected output destinations are rejected. A broken recurrence validator failed on the discovered fixture. `DAYBOOK_INCIDENT_CAPTURE=0` stops promotion while leaving ordinary private local traces alone. The separate provider replay format carries manually reviewed text and is never an automatic sanitization path.

The shared checks now require exact criterion and check IDs, typed evidence and matching file digests. A declaration of PASS alone no longer establishes local readiness. Missing or unrelated evidence, mixed verdicts, stale commits and unexecuted checks were tested. Approval and key custody remain external.

## Operational comparison

The original 48-hour baseline recorded four routine Tutor follow-ups and two for Daybook. Historical escaped defects were lower bounds. Production owner minutes, repeat incidence, production flake rates and live cost per finding remain **inconclusive**. No matching post-deployment window exists. Compare equal windows by project and risk after a separately authorized rollout. Zero manual intervention during synthetic controls does not measure production savings.

Local evidence lives under `~/Work/qa-runs/repair-3-6/` and the respective repository run directories. The independent review prompted additional fixes for computed destructuring and directory links. No hosted activation, merge, family-server restart or application-provider spend occurred in this repair.
