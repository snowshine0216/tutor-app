# Handoff · Three separate review sessions

## Update 2026-12-22 · Session 3 rewritten and split

The Tutor plan is now a [one-page overview](plan-tutor-tracing-evals.md) with five parts. Where older text below disagrees, this section wins. Older mentions of “plan 3 commands” or “plan 3 results” now mean part E.

| Part | Content |
|---|---|
| [A · Explanations](plan-tutor-explanations.md) | F08 and F09. Explain from the linked knowledge point, search only without a link |
| [B · Failures to rubrics](plan-tutor-error-analysis.md) | Rubrics after error analysis. Six in use now, the rest wait |
| [C · Voice fixes](plan-tutor-voice-fixes.md) | F01–F06 |
| [D · Phoenix](plan-tutor-phoenix.md) | Setup, what is recorded, retention |
| [E · Offline checks](plan-tutor-offline-checks.md) | Old results and the acceptance test for Session 2 |

- **Decided by the parent.** Local Phoenix with all content except raw audio. **90 days, confirmed**, with 20,000 traces as a safety cap. Linked knowledge point first. Rubrics only for failures that have happened. Effort goes to generated content and conversation, less to photo recognition.
- **First work.** F03, then the false “已清除” message, then the knowledge link. None of them needs Phoenix.
- **Before family data.** The setup and retention checks in part D must pass. None of this has been done.
- **Shared skill.** `~/.agents/skills/eval` is built. [Plan 2](plan-eval-workflow.md) still describes it as proposed.
- **State.** Documents only, not committed. No code, Phoenix setting or family record was changed. One free replay of recorded practice output was run. The longer draft is in the ignored `qa/runs/plan-archive/`.

## Active work

**Goal.** Review one plan per new session. The owner asked for planning and a handoff. No implementation, skill installation, global instruction edits, gate activation, data collection, model spending or rollout was approved by this request.

**Checkout.** Tutor `fix/t105-reading-worksheet`, inspected at `e89348e` in `/Users/snow/orca/workspaces/tutor-app/walleye`. The plans are local working files. Shared tooling is a separate checkout at `~/.agents`, rechecked on `main` at `7e4e42c` for Sessions 2 and 3 on 2026-12-21. Recheck both before work. Do not reset that tree. No new worker checkout or running job is attached to these plans. The existing root handoff about photo reading remains separate.

| Session | Review document | Scope and ownership |
|---|---|---|
| 1 | [Skills and seven-layer enforcement](plan-skills-and-enforcement.md) | Former plans 1 and 2 combined. Shared routing and repo adapters. Review skill boundaries and executable requirements first |
| 2 | [Reusable eval workflow](plan-eval-workflow.md) | Project-independent, deterministic-first eval implementation using Hamel and Shreya’s skills. Tutor is the first integration. Instruction comparisons are a separate experiment |
| 3 | [Tutor production tracing and evals](plan-tutor-tracing-evals.md) | Offline acceptance, traces in the existing Phoenix with expiry, [failure cases and rubric cards](tutor-eval-casebook.md), two-level checks and production monitoring |

All three drafts are ready for owner review. No implementation tickets are active. Review can occur independently. For implementation, agree on the policy interface before wiring the eval route. Tutor capture investigation can proceed independently of judge calibration. Keep the eval workflow outside Addy's files and keep product evidence separate from instruction experiments.

## Evidence and decisions

- **Enforcement.** Code or a CLI takes precedence whenever the decision is mechanical. The seven layers are codebase shape, static analysis, testing, formal methods, runtime, feedback loop and agent judgment. Quick, full, deep, replay, live, hosted and release remain execution stages. A skill suggestion or a green command exit cannot prove required checks ran.
- **Skill setup.** `node ~/.agents/scripts/trust-loop/bootstrap.mjs --repo "$PWD" --dry-run` proposed no files. `node ~/.agents/scripts/trust-loop/doctor.mjs --repo "$PWD"` passed. Reuse the existing feature map, correction ledger and criteria. The old shared router selected only unit and static classes for neutral changes to the parser, calculator, practice generator and voice relay. Do not confuse a standalone route with Tutor's full suite.
- **Session 2 recheck.** All four requests still selected feature work twice each. “Implement an eval for my SQL generator” also missed the eval route. Codex and Gemini link to the shared instructions and Claude imports them. Gemini CLI and Antigravity have separate adapters using the same file. Runtime discovery remains unproven.
- **Session 3 recheck.** The CI practice recording has 27 entries. The analysis recording has 66. The standalone worksheet replay can show five clean rows with one missing ID and another repeated. Require independent inventory checks. Superseded on platform choice: use the existing Phoenix, see the update above.
- **Historical Tutor evidence.** Six local offline results at `e89348e` remain under ignored `qa/runs/`. See plan 3 for explicit commands. The default practice replay returned zero calls. The synthetic recording yielded 34/42 clean practice and 8/24 clean explanation runs. Five worksheet scenarios had no reported findings. Scripted reading passed and both grading recordings gave 196/198 per blank. These do not measure current production quality.
- **Scoring correction.** Use human PASS as positive everywhere. The historical judge had TP 74, FN 9, FP 5, TN 0. TPR 89.2%, TNR and recall on FAIL 0%, precision on FAIL 0%. Eight explanation prompts differ from today's rubric. Keep this result report-only. The previous defect-positive TPR/TNR labels are superseded.
- **Decisions still open.** The general CLI is deferred. Numeric live ceilings, policy activation, minimum class sizes and production rollout are draft choices. No new human labels, second reviewer agreement, locked test run, live client probe or production completeness measurement exists. Require independent review of an eventual implementation revision.
- **Plan review.** A separate read-only review of the local drafts over `e89348e` found that format coverage alone could miss repeated stems. Plan 3 now distinguishes G-stem from G-variety and defines whole-sheet instruction compliance as primary. Four boundary examples matched the helper and `npm test -w shared -- practice-diversity` passed 14/14. This review concerns planning documents only.

### Local evidence index

The directories below are under `qa/runs/` and may be unavailable in another worktree. Use the committed synthetic fixtures and plan 3 commands to regenerate comparable offline results. Do not assume that the default real-set replay is empty elsewhere.

| Directory | Inspect |
|---|---|
| `20261220-023813-e89348e-eval-worksheets-replay` | `eval.json` and `report.md` |
| `20261220-023813-e89348e-eval-reading-scripted` | `eval.json` |
| `20261220-023813-e89348e-eval-grading-synthetic-replay` | `eval.json` and `report.md` |
| `20261220-023814-e89348e-eval-practice-real-replay` | `eval.json` with zero cases in this checkout |
| `20261220-023829-e89348e-eval-practice-synthetic-replay` | `eval.json` and per-case findings in `report.md` |
| `20261220-023814-e89348e-eval-judge-replay` | `judge.json` including all 14 disagreements and `report.md` |

## Resume

Use Node 24 as specified by Tutor. No credentials are needed for the read-only starting commands. Start in this checkout with `git status --short --branch`. The following prompts are independent. Copy just the session you want.

### Session 1 · Skills and enforcement

> Read tasks/handoff-evaluation-plans.md and tasks/plan-skills-and-enforcement.md. Review only plan 1 with me. Start with when bootstrap-trust-loop, correction-guard and correct apply. Show which rules become executable and how the seven layers are enforced without editing Addy's skills. Leave other plans and live settings alone.

First diagnostic — `node ~/.agents/scripts/trust-loop/routing.mjs --prompt "Implement the requested change" --paths backend/src/brain/parse.ts`. Compare selected IDs to the proposed parser obligations.

### Session 2 · Deterministic-first eval framework

> Read tasks/handoff-evaluation-plans.md and tasks/plan-eval-workflow.md. Review Session 2 with me. Show what “implement an eval” produces on a fresh project and what “run an eval” reuses. Walk through deterministic checks, negative controls, human review and the limits on judges. Keep project details in adapters. No implementation or installs.

First diagnostic — `node ~/.agents/scripts/trust-loop/routing.mjs --prompt "eval worksheet generation"`. Keep this separate from any claim about a real client session.

### Session 3 · Tutor

> Read tasks/handoff-evaluation-plans.md and tasks/plan-tutor-tracing-evals.md, then only the part you are working on. Follow the order in the overview: F03, the false “已清除” message, then the knowledge link in part A. Write rubrics only for failures that have happened. No spending, installation, restart or rollout without a go-ahead.

First diagnostic — reproduce F03 with a failing test for keyed `s o _ p` → “you” → “yes” in `backend/src/voice/tools/reading.test.ts`.
