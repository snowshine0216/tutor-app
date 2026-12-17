# Implementation plan — Agent verification and trust loop V1

[Specification](../docs/SPEC-agent-trust-loop.md) · [Ordered checklist](todo-agent-trust-loop.md)

**2026-12-17 · [Phase 1 baseline](../docs/qa/trust-baseline/README.md) completed. Phase 2 PR #18 published (awaiting owner review/key config). Phase 3 PR #2 published with CI green (awaiting `daybook-approval`). Phase 4 complete (`G01`–`G09`). Phase 5 complete ([pilot report](../docs/qa/trust-pilot-report.md)). Phase 6 pending.** The six phases remain in order. Begin with a cross-client baseline and a draft shared policy, prove the approach in Tutor and Daybook, then distribute it globally. No project changes, releases or global configuration changes are authorized by this document alone.

## Decisions from the combined review

| Question | Recommendation and rationale |
|---|---|
| Which work goes first? | Capture configuration drift in Phase 1. Make Tutor's correction evidence the first implementation slice. It has existing execution data, a concrete ambiguity and a cheap failure test. Wait for both projects before shipping global defaults. |
| How should Daybook gain types? | Preserve vanilla ESM. Pilot strict `allowJs`, `checkJs`, `noEmit` and JSDoc on time and scheduling modules. Expand in batches. Use checked constructors for minutes, dates and ranges. Validate file and model input at runtime. |
| How much formal verification? | Use bounded event exploration with explicit clock assumptions and small exact schedule checks. Escalate to Quint, TLA+ or Z3 for a demonstrated gap. Defer Lean and Coq. No claim of full liveness, physical billing correctness or optimal scheduling follows from a bounded test. |
| Which commands? | Adopt `npm run check:fast` and `npm run gate -- TASK` in both Node projects. Keep `npm run verify` as the full deterministic suite. Keep project-specific commands. Expose equivalents for other stacks. |
| Which global policy? | One maintained operating contract plus thin, tested client entry points. Preserve stricter local rules, permissions and tool-specific hooks. Confirm actual discovery before selecting a pointer, generated section or symlink. |
| Which hosted model? | Reuse Daybook's separation of local grade, signed attestation, fresh CI and explicit owner authorization. Prepare Tutor's policy as a proposal. Check applicable hosted capabilities and existing protections before activation. Avoid blanket approval prompts for routine local checks. |
| Which tools? | Prefer existing dependencies and fixtures. Compare Biome or ESLint, Knip, dependency-cruiser, fast-check and Stryker against seeded defects, false positives, execution time and maintenance cost. Adopt the smallest useful set per project with required approvals. |

## Evidence behind the order

- Tutor at `a58a06f` recorded 1,932 passing tests and 22 journeys in a saved 133.5-second run. Of 195 ledger test references, 178 matched one passing test by path and title fragment, 15 matched multiple tests and two used source notation differing from the runtime title. R14 and R24 illustrate parameterization. These are matching diagnostics, not a count of missing tests. Recheck at implementation time.
- Tutor already has [seeded verifier tests](../qa/src/selftest-cli.ts), [worksheet constraints](../backend/src/brain/worksheet.ts), [a typed relay input](../backend/src/voice/relay.ts) and [mutation inside full verification](../qa/src/steps.ts). Extend these. Keep existing prompt checks where required and supplement them with behavior tests.
- Daybook's `tests/lib/schedule.fuzz.test.mjs` already generates 500 random inputs for one property. `tests/lib/plan-io.test.mjs` exercises random round trips. Extend minute and recurrence cases and use an independent reference. Preserve existing J7 and J17 layout assertions. The inspected `scripts/rules-baseline.json` had nine exceptions.
- Global Claude and Codex instructions differ on merge authority. The Codex pointer references a retired routing document. The inspected Gemini home had no `GEMINI.md`. Treat client discovery and remote protection as facts to test. Never infer enforcement from a file's presence.
- History counts depend on how forks, subagents and resumed sessions are counted. Measure observed outcomes. Avoid using unvalidated estimates of prompt-related failures or assuming a past correction permanently eliminated a defect.

## Execution map

The checklist owns progress. Phase codes below refer to its task ranges. Register implementation tasks in each project's native task format before using its gate. Retain the cross-project ID as a reference. Tutor uses local task and evidence conventions. Daybook validates task IDs against specific plan or correction tables in `scripts/gate-git.mjs`. This planning document does not register tasks there.

### Phase 1 — Establish the baseline · A01–A06

Snapshot revisions and **effective** policy in both primary checkouts and disposable worktrees. Compare feature surfaces with maps, checks, corrections and evidence. Capture the owner actions that remain after automation. Define reproducible controls before modifying either gate.

Deliver a sanitized inventory, timing samples, control matrix and draft operating contract. Keep private observations outside Git. Classify each historical finding as observed, reproduced, inferred or unknown. Select one control that should pass and one that should fail for every new enforcement rule.

### Phase 2 — Strengthen Tutor · B01–B18

1. Join stable correction IDs to runtime results. Extend [C5](../qa/src/checks/corrections.ts), [run parsing](../qa/src/runfiles.ts) and [verification](../qa/src/verify.ts). Compare old and new mappings in report-only mode. Resolve parameterized groups and planned gaps before enforcement. Verify the feature map, skill recipes and required evals together.
2. Split fast feedback from closure without weakening existing verification. Add a fresh grader using the project's trusted review path. Bind signed evidence to the exact task, revision, run and policy. Stage hosted verification and proposed settings separately.
3. Tighten type checks in small module batches. Start with `noUncheckedIndexedAccess`, `noImplicitReturns` and `noFallthroughCasesInSwitch`. Check shared imports, provider isolation and the storage boundary. Confirm dynamic consumers before removing any candidate dead code.
4. Consolidate mistake recording around a typed source and a single write decision. Validate grade, reading and practice results, including malformed data, six-question fixtures and user-selected language and option rules. Test number, pinyin, spoken output and diversity properties.
5. Characterize current relay effects before extracting a pure transition function returning a new state and effects. Model late events by session generation. Explore bounded sequences with a fake provider and virtual clock. Replay failures through the real relay and browser. Preserve the public voice interface.

**Exit** · A skipped cited test, absent required CI result, stale callback, invalid worksheet and omitted mistake are each caught by the intended layer. Full offline verification still includes mutation and all journeys. Hosted status remains unproven pending a real authorized run.

### Phase 3 — Strengthen Daybook · C01–C15

1. Extend `scripts/gate-policy.mjs` and `scripts/complete.mjs` to reconcile expected criterion IDs, ledger checks and actual results. Preserve signed grade-only commits, existing independent review and owner approval.
2. Add incremental JavaScript type checking and syntax-aware boundaries. Keep `prototype/` outside runtime imports. Track each baseline exception to a focused fix. Preserve the no-build startup path.
3. Expand seeded tests for minute-level availability, date ranges, daily caps, recurrence, pins and undo. Generate infeasible cases too. Require a reason for unplaced occurrences. Distinguish an authorized manual override from a violation introduced by the scheduler. Keep the exact reference independent of production validators. A valid greedy result need not be optimal.
4. Check mutation sensitivity in the domain and grading scripts. Model CLI and server writers sharing temporary files. Reproduce lost updates using synchronized reads, controlled interruption and restart. Decide between one writer or explicit revision conflicts using the supported product behavior. Verify UI outcomes against storage.

**Exit** · An omitted criterion, broken ledger check, alias import, moved pin, silently lost update and broken mobile capture all fail. The grade-only commit and current complete suite still pass on good controls.

### Phase 4 — Extract the global workflow · G01–G09

Move proven common rules into `~/.agents/OPERATING-CONTRACT.md`. Include plan-first behavior, owner boundaries, binary rubric questions, correction handling and the meaning of done. Preserve client-only settings separately. Test installation against disposable homes and existing user content before touching live configuration.

Extend `create-verification-skill`, `maintain-verification-skill` and `correct`. Provide a `bootstrap-trust-loop` entry point that detects existing commands, proposes only missing pieces and supports a dry run. Use a minimal Node or Python profile as appropriate. Never install all analysis tools or enable hosted protections indiscriminately.

Use one reviewer interface with explicitly configured adapters. Validate actual read-only execution, fresh context, artifact access and output before enabling each adapter. A builder using any client can invoke a trusted grader. The reviewer need not use the builder's client. Preserve the existing trusted grader until another adapter passes qualification.

**Exit** · Repeated bootstrap is safe, drift produces an actionable diagnosis, a missing reviewer cannot produce PASS and existing project checks work without personal configuration.

### Phase 5 — Validate on an unrelated project · P01–P03

Use a disposable local CLI with a persistent collection, one add/list journey and a duplicate-ID invariant. Prefer a different runtime from the two applications. Create passing and failing changes and run from fresh checkouts. Test each available client and a shell-only environment. Record setup steps and missing prerequisites. A shell can test deterministic checks without claiming an independent grade.

**Exit** · No routine owner steps after provisioning. All controls produce the expected decisions. Log client-specific gaps. Reapply any template corrections to the pilot and retest both source projects.

### Phase 6 — Close the runtime feedback loop · F01–F06

Record minimal metadata at the owning boundary. Reuse Tutor's usage tracking and Daybook's trace and replay modules. Emit an allowlisted event sequence for a simulated cancelled voice reply and a sanitized schedule case for a recurrence failure. Provide a local `npm run trace:to-test -- TRACE_ID` path in Daybook. Reject sensitive or unknown fields before writing output. Keep proposed cases separate from approved truth.

In test, fail on invariant violations. In use, prevent invalid writes, show recovery and emit a safe diagnostic. Keep timers, event ordering and seeds reproducible. Use a local toggle or revision rollback. Compare comparable task samples with Phase 1 and document measurement limits.

**Exit** · Each project demonstrates incident → safe fixture → failure on broken behavior → success on repair → permanent coverage. Repeating the same incident does not multiply fixtures.

## Verification and operating boundaries

| Stage | Command or action | Evidence |
|---|---|---|
| Tutor today | `npm run verify:checks`, `npm run typecheck`, `npm test`, `npm run verify:selftest`, `npm run verify` | Full clean report, tests and journeys under `qa/runs/`, seeded fault outcomes |
| Tutor model changes | `npm run eval -- grading`, `npm run eval -- practice` and applicable reading or worksheet replay | Recorded input versions and per-case results. Live calls require separate authorization. |
| Daybook today | `npm run check`, `E2E_LIVE=0 npm run verify` with an isolated data directory | Full run under `verification/runs/` and valid journey artifacts |
| Daybook trusted checkout | `npm run gate -- TASK`, then `npm run complete -- TASK RUN_ID` with registered values | Independent grade and signed commit. The gate creates a commit and requires configured signing and reviewer access. |
| Proposed fast path | `npm run check:fast` | Focused checks, types and contracts. Measure warm runs against a provisional ten-second goal. Never sufficient for closure. |
| Proposed closure | `npm run gate -- TASK` | Full clean deterministic run plus independent assessment. Report hosted verification and owner approval separately. Time the suite and reviewer separately. |

Run with locked dependencies, isolated browser profiles, ephemeral ports, synthetic stores, fixed clocks and seeds, and no provider access by default. Check a clean worktree with no environment file. Never search another checkout for credentials. Use approved project-local secret configuration solely for authorized live work. Verify hook installation in each checkout. Local hooks provide early feedback and can be bypassed.

For hosted checks, verify the trusted workflow and expected source, candidate revision and current policy. Use a trusted signing boundary outside branch-controlled code. Never expose private keys to an untrusted checkout. Test with disposable keys. Propose a policy diff and recovery procedure before owner-controlled changes to rulesets, trust keys or approval environments. Keep production publishing separate.

## Dependencies, rollout and recovery

- Parallelize only independent inventories, focused fixtures and project-local analyses in separately owned checkouts. Serialize policy/schema decisions, Git integration and changes sharing a runner. Verify the integrated revision after each group.
- Run new checks alongside the existing gate first. Resolve false positives and record justified, narrowly scoped exceptions. Enforce only after good and bad controls agree. Never remove an existing safeguard during a trial.
- At checkpoints record implementation revision, command, run and artifact reference, findings, outstanding permissions and next task. The agent performs routine reruns. Batch subjective decisions into concrete yes/no questions.
- Roll back a faulty change with a scoped revert. Restore the prior working policy and client settings from reviewed backups. Disable new telemetry independently. Keep existing gates and user data intact.
- Before activation, confirm tool dependencies, signer location, owner approval scope and hosted capability on each project. These are implementation decisions subject to existing authority. None blocks saving the plan.
