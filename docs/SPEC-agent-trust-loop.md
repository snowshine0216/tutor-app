# Agent verification and trust loop — V1

**Status** · Phase 3–6 local audit repairs implemented on 2026-12-18. See the [current checklist](../tasks/todo-agent-trust-loop.md) for pending independent and hosted decisions. Original review on 2026-12-17 ([baseline](qa/trust-baseline/README.md) · [pilot](qa/trust-pilot-report.md) · [outcome report](qa/trust-outcome-report.md)). Owner publication/merge decisions remain open for Tutor PR #18 (`H1`/`B08`), Daybook PR #2 (`daybook-approval`), and Daybook Phase 6 branch (`feat/daybook-runtime-feedback`).

The merged draft incorporates a second design review. Specific tools, migration choices and hosted settings below are recommendations. This document grants no administrative or spending authority.

[Implementation plan](../tasks/plan-agent-trust-loop.md) · [Task checklist](../tasks/todo-agent-trust-loop.md) · [Existing Tutor QA specification](SPEC-qa.md)

## Objective

An agent working in Tutor, Daybook or a new project can discover what correct behavior means, exercise the product, repair failures and present independently checked evidence. The owner spends less time running commands, checking coverage and reporting repeated defects. The owner retains decisions about ambiguous intent, irreversible actions, private data and cost.

For each correction, preserve the smallest safe reproduction, strengthen the earliest effective safeguard, demonstrate failure on the broken behavior and success after repair, and connect the evidence to the affected capability. When a quality judgment cannot yet be automated, record the observable yes/no question and the remaining uncertainty.

## Capability map and acceptance criteria

Each ID identifies one phase and its acceptance criteria. The repositories own their executable checks. Shared configuration supplies defaults, discovery and templates. The dependency order below allows a blocked hosted or paid check to remain explicit while unrelated local work continues.

| Phase and ID | Deliverable | Depends on |
|---|---|---|
| 1 · baseline | Inventory and measures of current coverage and effort | Existing project records |
| 2 · tutor | Verifiable correction coverage and independent readiness checks | baseline |
| 3 · daybook | Criterion coverage and stronger domain checks | baseline, lessons from tutor |
| 4 · global | Portable workflow and configuration checks | tutor, daybook |
| 5 · pilot | Reproducible adoption in an unrelated project | global |
| 6 · feedback | Runtime incidents become safe regression cases | pilot and both project adapters |

### Phase 1 — Establish the baseline

- **B1** Reconcile user-facing entry points, feature maps, tasks, corrections, tests, journeys, evals and stored reports in both projects. Every discovered capability has an owner, relevant invariants and a status of proven, partial, missing or unknown. List orphan checks and unmapped surfaces.
- **B2** Record revisions, sample windows, commands, durations and data gaps. Separate routine owner intervention from decisions about product intent, spending and release. Deduplicate resumed conversations and exclude raw messages from tracked artifacts.
- **B3** Freeze representative historical failures and passing controls as sanitized examples for evaluating the verifier. Record expected rejection reasons before changing enforcement.
- **B4** Compare the effective instructions, hooks and available verification commands of each client. Draft the smallest common operating contract in an isolated fixture. Record which behavior depends on a specific client and which the repository can enforce independently.

### Phase 2 — Strengthen Tutor

- **T1** Resolve every correction to a stable executable check or an explicit outstanding gap. Support parameterized tests and intentional groups with defined membership. A title in source, an empty group or a skipped member cannot establish a pass.
- **T2** Trace a first incorrect answer across photo, voice, practice and homework flows to the correct store. Verify confirmation where required, preservation of the first answer, repeat handling and calculator authority. Exercise a truncated worksheet and premature hint in offline tests. State exactly what remains untested live.
- **T3** Require complete task evidence and a fresh independent grade for the candidate. Reject stale or dirty runs, a missing journey, a weakened verifier without required review, or an unproven criterion.
- **T4** Run deterministic checks in isolated CI without family data or provider credentials. Hosted readiness requires every named mandatory check to succeed on the expected revision. Missing, skipped, neutral and stale required results block readiness. Local verification and owner authorization remain distinct.
- **T5** Model voice session transitions explicitly. Exercise interruption, late callbacks, reconnect, timeout, new photo and close against a virtual clock. A completed turn must produce a response, visible recovery or cancellation within the modeled deadline. Closed sessions release pending work and preserve recorded usage. Publish assumptions, bounds and counterexamples.
- **T6** Enforce provider output contracts for grading, reading and practice. Check supported worksheet constraints in code, detect known truncation and surface uncertainty when the source cannot establish completeness. Reject or safely recover from malformed responses within the authorized budget. Test equivalence and edge cases in the pure core.
- **T7** Introduce stricter TypeScript and import checks incrementally. Reject new unreviewed violations between shared logic, frontend, backend, storage and provider code. Detect unused exports with explicit exceptions for real entry points.

### Phase 3 — Strengthen Daybook

- **D1** Bind every registered acceptance criterion to an evidence type and result. Preserve the signed independent grade, isolated grade commit, hosted rerun and owner approval. A report that omits one criterion fails even if all supplied rows say MET.
- **D2** Enforce the pure core and provider gateway boundaries through syntax and import analysis. Check representative aliases, indirect imports and harmless text. Keep dependency additions subject to project approval.
- **D3** Check scheduling invariants over generated examples, including minute precision, recurrence, pins, conflicting availability, undo and reload. Compare small cases with an independent reference. Reject seeded violations and retain the smallest failing input and seed.
- **D4** Specify the supported writer contract. Explore concurrent writes and interruption using a bounded model and deterministic integration tests. Every acknowledged update survives recovery or produces a visible conflict under that contract. Publish explored bounds and residual risks.
- **D5** Exercise real UI and storage together. Verify that the mobile calendar is in frame, long task titles stay inside their slots and accepted changes survive restart. A screenshot file alone cannot establish these properties.
- **D6** Keep vanilla ESM and a build-free runtime. Introduce no-emit JavaScript checking with JSDoc, starting with dates, minutes and scheduling, then server boundaries. Validate untrusted inputs at runtime. Ratchet down existing rule exceptions without hiding new ones.
- **D7** Apply the executed-check requirement to the Daybook correction ledger. Target mutations at scheduling, recurrence, time and grade policy. Every agreed fault must be detected for its intended reason. Investigate survivors individually.

### Phase 4 — Extract the global workflow

- **G1** Give Claude, Codex and Antigravity the same repository discovery path. Extend existing creation and maintenance skills. A clean checkout can still run required local checks without personal skills.
- **G2** Check instruction pointers, skill links, supported commands, feature maps, grader entry points and conflicting instructions. Diagnose missing resources with a path and corrective action. Never silently weaken a rule.
- **G3** Generate the completion summary from evidence. Route fast checks during development, full checks at closure, deep checks according to risk and live work only within authorization. Test the global workflow and its failure cases in isolation.
- **G4** Maintain shared policy in `~/.agents/OPERATING-CONTRACT.md` with validated, client-specific entry points. Preserve client-only behavior and stricter project rules. Include planning before substantive edits, binary calibration and automated correction handling. Prove discovery in each supported client before retiring any existing instructions.
- **G5** Supply a repeatable, non-destructive project bootstrap and a reviewer interface. Require a fresh, read-only grader approved for the project. A missing reviewer produces UNPROVEN. No silent fallback to self-review, a less restricted client or an unapproved paid service.

### Phase 5 — Validate on a new project

- **P1** In a disposable, unrelated small project, discover the interface, add a user journey, define an invariant and run independent verification from a clean checkout. No Tutor or Daybook paths, private resources or specialized application code may be required.
- **P2** Demonstrate a good change, a broken change, a stale report and a missing check. Each must produce its expected verdict without owner intervention. Record actual client-by-client results, including unavailable clients as unverified.
- **P3** Repeat adoption after removing personal configuration from the test environment. Measure setup effort, verification latency and manual steps. Feed reusable improvements back into the shared workflow and rerun both original projects.

### Phase 6 — Close the runtime feedback loop

- **F1** Capture minimal, privacy-safe incident metadata. Associate symptoms with a release, capability, scenario and outcome. Keep raw traces local and excluded from publication. Check redaction with synthetic sensitive values.
- **F2** Promote one representative Tutor and one Daybook incident into deterministic replay. Demonstrate rejection on a broken version and acceptance after repair. A repeated incident links to its existing case.
- **F3** Compare owner effort, escaped defects, repeat defects and verification cost with Phase 1. Report remaining unknowns. Demonstrate disabling new observation or reverting the change without losing user data or bypassing existing safeguards.
- **F4** Record only allowlisted voice event kinds, relative timings, synthetic correlation IDs, outcome and necessary numeric counters. Reuse Daybook's local replay infrastructure to derive a sanitized fixture from an incident ID. Reject unknown fields, require review before changing gold and never export raw input by default.

## Verification contract

Use a versioned representation derived from each project's existing sources. Maintain one authoritative declaration per fact. Generate or validate secondary views such as skill recipes and feature indexes. Keep evidence outside version control where it can contain sensitive material.

| Record | Required semantics |
|---|---|
| Capability | Stable ID, user outcome, entry points, owning modules, invariants, related correction IDs |
| Criterion | Stable ID, expected observable outcome, required evidence kinds, relevant modes and applicability rule |
| Check | Stable ID, executable target, expected cases or group membership, fixture or seed, required environment |
| Run | Project, task, implementation revision, clean state, run ID, policy and fixture versions, environment, steps, durations, results and artifact references |
| Grade | Independent reviewer, candidate and run identity, one result per expected criterion, evidence references, counterexamples and unresolved risks |
| Decision | Local result, hosted result, live coverage, remaining human decisions and precise failure reasons |

For example, Tutor's `learning.record-first-answer` covers four entry points. An integration check reads the stored attempt after an incorrect answer followed by a correction. The voice journey also verifies the dashboard destination. A change to provider behavior triggers a separate live-evidence decision. Passing replay proves the recorded scenario only.

### Decision rules

1. Derive the required set from the accepted task, existing policy, changed paths and affected capabilities before evaluating submitted results. Include shared dependencies. Unknown impact selects the full suite and records the unresolved mapping.
2. Validate the clean candidate, run, policy and expected evidence. Reject duplicate or unknown identifiers, missing artifacts, unexpected omissions and evidence from another revision. Preserve Daybook's explicit grade-only commit relationship.
3. Collect evidence at the appropriate boundary. Distinguish deterministic checks, recorded replay, live provider evaluations and deployed observations. Conditional exclusions need a recorded reason. Required unavailable evidence is **UNPROVEN**.
4. A failing check or counterexample produces **FAIL**. Missing or inconclusive evidence produces **UNPROVEN**. Only a complete successful set earns **PASS** for that stage. A partial or flaky run cannot close a task. Retain failed attempts when retrying infrastructure errors.
5. A fresh grader inspects the original requirements and artifacts, challenges the implementation with a counterexample and returns criterion-level findings. The builder repairs and reruns affected checks and the full closure gate. Review changes to policy, fixtures and graders separately from the behavior they judge.
6. Report local, hosted and release states separately. An unsigned reviewer statement records what was reviewed, not who reviewed it (parent correction 2026-12-21), while the evidence and independent review establish the scope of its claims. A passing check grants no authority to merge, deploy or spend.

## Engineering approach

| Layer | V1 approach |
|---|---|
| Codebase shape | Prefer validated domain states, pure decisions and explicit I/O boundaries. Consolidate repeated failure paths. Use syntax-aware codemods for broad migrations and remove obsolete APIs only after compatibility checks and authorization. |
| Static analysis | Type checking, formatting, import rules, dependency checks and unused-code detection. Baseline existing findings and scrutinize newly introduced violations. |
| Behavior | Favor real journeys and integration checks. Use focused unit tests for pure rules, golden fixtures for known outputs, property and differential tests, contracts and targeted mutations for important invariants. |
| Formal methods | Explore bounded voice and persistence models and compare small schedules with an independent exact checker. State assumptions and counterexamples. Consider TLA+, Quint or Z3 when the model justifies the dependency. Runtime assertions check individual executions. |
| Runtime | Use assertions, redacted traces, deterministic replay, reversible flags and limited rollout where appropriate. |
| Feedback | Isolate data, clock, ports, network and random seeds. Keep local feedback fast and full verification reproducible in CI. |
| Judgment | Reserve independent judgment for missing scenarios, usability, pedagogy and evidence quality. Ask the owner only about genuine ambiguity or reserved decisions. |

## Safety and scope

- Always preserve existing project rules, paid-call limits, current verification strength and the separation between builder and grader. Protect committed verdicts, grader policy and approved gold data. Keep regression inputs synthetic or sanitized.
- Obtain explicit authorization for paid calls, privacy-sensitive transfers, protected merges, deployment, server restarts, destructive changes and changes to protected settings. Respect each project's dependency, schema, baseline and publishing rules. A previous task's budget never carries forward.
- Never commit credentials, private signing material, family photos, audio, personal notes, raw chat transcripts or unredacted traces. Never let a branch approve itself, change expected evidence to hide a failure or disable a guard to get a pass.
- Deferred beyond V1 are a universal verification framework, whole-application formal proof, broad product rewrites and autonomous release authority. Choose additional solvers or infrastructure only after measuring the need.

## Measuring success

Compare comparable completed tasks by project and risk class over equal windows. Record sample counts and missing data. Measure owner minutes when directly available, routine requests per task, reported defects after completion, repeated defects per correction, criteria with executed proof, reviewer findings converted to checks, seeded faults detected, flaky runs, verification latency and authorized live cost per distinct finding.

The controlled acceptance target is zero routine owner steps for the offline pilot, all agreed faulty controls rejected for the intended reason and all good controls accepted. The longer-term goal is lower owner effort and fewer escaped defects. Report insufficient evidence when follow-up data is sparse.
