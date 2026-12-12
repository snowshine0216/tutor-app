# Implementation Plan: QA harness (agent verification + evaluation)

Spec: `docs/SPEC-qa.md` (approved 2026-12-11; QD6–QD8 proposed here). Concepts and reasoning: `docs/qa/concepts.md`.
Tasks: `tasks/todo-qa.md` (T38–T59, H1–H3). Branch `snowshine0216/agent-verification` (from `main` 049eacd); one
scoped commit per task; PR to `main` at the end, merged only with the parent's go-ahead.

## Architecture decisions (summary; full table in spec §10)
- New workspace `qa/` (`@tutor/qa`), TypeScript run with `tsx`, imports `@tutor/shared` and backend modules. All
  logic (checks, guard classifier, evidence gate, eval metrics, report builder) is pure functions with unit tests;
  I/O stays in thin runners.
- Fake providers are injected through `AppDeps` by `qa/e2e/server.ts` (QD2), so production code is unchanged apart from
  the spend and dataDir guards.
- With QD6–QD8 approved: the journey map is `.claude/skills/verify-tutor/` (pstack format), the corrections table
  lives in `CLAUDE.md`, and five pstack skills are copied into `~/.agents/skills/`.

## Dependency graph
```
T38 qa workspace + verify report ─┬─ T39 checks C1 C2 C3 C7 ── T40 corrections table + C4 C5 C8 ─┐
                                  ├─ T41 one-way-door guards (hooks + runtime) ───────────────────┤
                                  └─ T42 evidence gate verify:done ───────────────────────────────┤ Checkpoint P1
T43 fake-mode server + synthetic seed ── T44 Playwright + verify-tutor skill + J1 ─┬─ T45 J2 J3 J6 ┐
                                                                                  ├─ T46 J7 J8 J9 ┤
                                                                                  └─ T47 J4 J5 voice ┤
                                                                       T48 C6 coverage + e2e in verify ┘ Checkpoint P2
T49 synthetic grading set ── T50 eval metrics + compare (pure) ── T51 eval runner ── T52 baselines (spend) ┐
                                                          T53 practice + explain eval (judge, H2) ───────┘ Checkpoint P3
T54 reviewer brief + review:codex   T55 Stryker   T56 verify:selftest ── T57 dogfood review ── Checkpoint P4
T58 agent scorecard ── T59 playbook + release (v0.3.0, PR)
```
P2 depends on T38 and T41 (the dataDir guard). P3 depends on T43 (seam) and T41 (spend guard). P4's T56 needs P1 and P2.

## Phases and checkpoints
- **P1 Gates and guards** (T38–T42). Checkpoint: `npm run verify` green on a clean checkout; guards shown blocking (tests); fresh-context review of P1.
- **P2 Real-user journeys** (T43–T48). Checkpoint: J1–J9 green with screenshots and video, no keys, < 5 min; parent watches J1's video (two-minute look).
- **P3 Evals** (T49–T53). Checkpoint: baselines committed; `eval:compare` fails on the doctored replay; parent labels done (H1, H2).
- **P4 Independent grading** (T54–T57). Checkpoint: selftest catches every seeded bug; Codex + fresh reviews resolved; mutation ≥ 85 % on `verify.ts`.
- **P5 Learning loop** (T58–T59). Checkpoint: playbook reviewed by the parent; PR open.

Order follows the dependency graph, with the riskiest unknowns early in each phase: T43 (can the app boot fully on fakes?) and T47 (scripted voice) are the highest-risk items.

## Risks and mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Voice journey (J4) needs a scripted fake that emits tool calls mid-stream | High | Reuse `fakeVoice` + `voice/seeduplex/__fixtures__/spike-session.jsonl` frames; if it takes more than one session, ship J4 as `api` evidence (relay test) and log the gap |
| Playwright with installed Chrome differs from the iPad's Safari | Med | Journeys prove behaviour; Safari-only issues stay a `human` AC (parent's iPad check per release) |
| No Chinese handwriting font on this Mac | Med | Use Kaiti/Songti with jitter and noise; real set (H1) covers true handwriting |
| Synthetic set flatters the models | Med | Real set gate (H1); report both sets separately, never merged |
| Hooks block legitimate work and get disabled | Med | Classifier only matches clear one-way-door patterns; each rule tested with should-block and should-pass cases |
| Judge noise | Med | Calibration against 20 parent labels (H2); below 80 % agreement the judge is report-only, never a gate |
| `verify` gets slow and agents skip it | Med | Budget < 5 min; `verify:checks` and `npm test` stay fast (< 30 s) as the inner loop |
| Spend overrun | Low | Estimate before run, `--budget` cap (default ¥5), `ALLOW_SPEND` |

## Human tasks (parent)
- **H1** Label ground truth for the 7 saved photos in 识别测试 (≈ 15 min), before T52.
- **H2** Label about 20 practice and explain items (good / not good + one word why) for judge calibration, before T53 closes.
- **H3** Approve QD6–QD8 (pstack) with this plan.

## Open questions
None beyond H3.
