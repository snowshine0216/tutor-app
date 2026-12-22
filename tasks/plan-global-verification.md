# 1A · Global instructions and skills

[Session 1 overview](plan-skills-and-enforcement.md) · [Project onboarding](plan-project-onboarding.md)

**Planning only.** Edit shared workflow rules in **`~/.agents/AGENTS.md`**. Keep one regular file as the source. Client entry points supply discovery and client-specific guidance. Repositories own domain rules and commands. This plan leaves the installed files and settings unchanged.

**Build order.** Start with the [shared Pstack rules](#what-to-borrow-from-pstack) and [portable test suite](#portability-check-before-project-work). Verify and pin the common runner before any application changes. Project onboarding supplies local bindings to that version.

## What to borrow from Pstack

**Implement these six rules once in the shared runner before enhancing any application.** The names below are proposed policy IDs. They identify the requirement independently of language, repository layout and native test name. Record the pinned source and the reason for each rule in `~/.agents/scripts/trust-loop/README.md`. Keep both formal-authoring skills deferred. The checks must run offline without Pstack.

| Source and rule ID | What the shared code must enforce | Failure to demonstrate in a disposable fixture |
|---|---|---|
| [Encode lessons in structure](https://github.com/backnotprop/pstack/blob/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/skills/principle-encode-lessons-in-structure/SKILL.md) · `correction.proof` | For an executable correction, `correct-check.mjs` binds its record to the exact case, intended pre-fix failure and passing control | Substituting an unrelated green test or a setup failure cannot close the correction |
| [Type discipline](https://github.com/backnotprop/pstack/blob/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/skills/principle-type-system-discipline/SKILL.md) · `boundary.validity` | For a changed typed or validated boundary, `routing.mjs` requires evidence for both valid and invalid examples. Accept a native compile-negative test or runtime contract check appropriate to the boundary | Remove a required field check. The invalid case must fail while the valid case still passes |
| [Blast radius](https://github.com/backnotprop/pstack/blob/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/skills/blast-radius/SKILL.md) · `impact.coverage` | `verify-map.mjs` and `routing.mjs` follow declared dependencies from changed producers to affected consumers. Include each reachable obligation once, handle cycles and flag unresolved edges | A neutral producer-only diff must still select a downstream behavior test. Removing the edge in the candidate cannot erase the base requirement |
| [Test behavior](https://github.com/backnotprop/pstack/blob/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/skills/principle-test-behavior-not-implementation/SKILL.md) · `behavior.proof` | For a changed behavior, `runner-result.mjs` matches named assertions to a reviewed observable outcome. Require fault evidence for new safeguards | A broken output must fail its assertion. An internal refactor preserving the output must pass. Ignore unrelated successes |
| [Create formal verification](https://github.com/backnotprop/pstack/blob/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/skills/create-formal-verification-skill/SKILL.md) · `model.scope` | For a required model, `artifact-result.mjs` checks the invariant, covered symbols, assumptions, bounds, executed search and known failing variant. Distinguish bounded checks from proofs | Empty exploration, missing bounds or a verifier that accepts the broken variant cannot pass |
| [Maintain formal verification](https://github.com/backnotprop/pstack/blob/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/skills/maintain-formal-verification-skill/SKILL.md) · `model.freshness` | Compare covered code, event set and model inputs with the reviewed revision. Require a correspondence review and rerun after drift. Keep the original failure visible | Add an event outside the old model. Its green report must stay `UNPROVEN` until reviewed, including when the candidate edits the recorded revision |

These checks validate selection, evidence and coverage. Project authors define the expected behavior, test inputs and fault variants. An independent review assesses whether the chosen assertion or model really covers the risk. Never infer semantic adequacy from a case name or a file hash.

### Portability check before project work

1. **Build the shared implementation.** Extend the modules above and `run-policy-checks.mjs` under `~/.agents/scripts/trust-loop/`. Define a versioned adapter format for capabilities, dependency edges, native command IDs, expected cases and result locations. Keep rule applicability, minimum checks and pass criteria in shared code. Apply the same mechanism to separate [property testing and fuzzing](#separate-property-tests-from-fuzzing).
2. **Prove it in isolation.** Add `tests/trust-loop/portability.test.mjs` in the shared checkout. Feed the same risks to two disposable projects with different file trees and runners, such as npm and Make. Compare normalized rule IDs and verdicts. Each rule must pass its valid control and reject its broken or incomplete control. Also exercise an unknown boundary, absent mapping, renamed file, skipped case and stale result. Require a nonzero verification exit on the negative fixtures.
3. **Pin the tested version.** Record the shared revision, schema version and fixture results. Provide an offline bundle or reviewed vendored snapshot of that revision. Rerun the fixture suite from a clean workspace without the personal home, global skills or hooks. Only then begin [project integration](plan-project-onboarding.md#3-connect-the-native-runner). This proves the shared mechanism in fixtures. Real cross-project portability still requires two independent repository pilots.

**For each new repository**, provide a thin adapter that maps paths and symbols to capabilities, declares dependencies and maps required outcomes to native commands and evidence. For example, declaring an untrusted decoder selects both property and fuzz checks even if the adapter supplies only one command. The shared runner reports the missing check. A project may add stronger requirements. A missing binding or unreviewed candidate policy cannot reduce shared minimums.

**Versioning.** Keep the schema and fixture suite alongside the shared implementation. Record the runner revision and schema version with each run. An incompatible adapter yields `UNPROVEN`. Upgrade a project by changing the pin, rerunning the shared controls and comparing its selected checks before activation. Roll back to the last reviewed pin on unexplained coverage loss.

<details>
<summary>When and how to add the optional Pstack skills later</summary>

- **Create** only when an approved project has a consequential unresolved property, such as a race between cancellation and retry, and needs help authoring a separate verifier. Name the verifier, owner and allowed dependencies first. Require a reproducible counterexample and a passing control before relying on the result.
- **Maintain** when a project already has a verifier and needs an explicit audit across commits. It can be useful independently of the creation skill. Update verification separately from product repairs. Never weaken a property merely to restore a pass.
- **Install selectively after approval.** Review only the selected directories at [`b504150`](https://github.com/backnotprop/pstack/tree/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/skills) in an isolated checkout. Retain supporting files, [MIT notice](https://github.com/backnotprop/pstack/blob/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/LICENSE), source URL, revision and local changes. Preserve `disable-model-invocation: true` and `allow_implicit_invocation: false`. Test direct invocation, quoted names and ordinary edits in disposable client homes before exposing the chosen skill through the [shared paths](#global-skill-paths).
- **Resolve upstream assumptions.** The creation recipe generates a project skill and directs TLA+ users to [`statechart`](https://github.com/backnotprop/pstack/blob/b5041504c48fc9b357237d79e1fb6ebcbfe277ce/skills/statechart/SKILL.md). Where a project already has a recipe, extend it and preserve raw verifier output with a readable failure trace. Record that adaptation explicitly. Defer `statechart` unless diagrams are separately requested. Skip `poteto-mode` and a second TDD router.
- **Preserve existing copies.** Five local source records point to [`9fa04c9`](https://github.com/backnotprop/pstack/tree/9fa04c93a927f6e2adf50803acd227bfb55d77af/skills), including `correct`. Keep the remaining four pinned. Review upgrades by diff and repeat the controls before switching.

</details>

## Shared policy and runner

### Automatic detection, test creation and enforcement

**Proposed rule for the canonical `~/.agents/AGENTS.md`**

> At intake and whenever scope or code changes, determine which checks apply. During approved implementation, write or extend missing tests in the same change, prove they detect the intended failure and rerun verification. Do this without waiting for the user to request a testing technique. For planning or read-only review, identify gaps without creating tests.

| When | Owner | Required behavior |
|---|---|---|
| Intake | Agent and `routing.mjs` | Start with the project baseline and accepted criteria. Infer likely risks from the request and affected capabilities. Before coding, compare them with the [project test matrix](plan-project-onboarding.md#which-checks-run-and-why). Prompt wording may add requirements. It cannot waive them |
| Scope change, correction or edit | Project adapter and shared selector | Recompute from added, modified, deleted and renamed paths, affected symbols, schemas and callers. Include staged, unstaged and new nonignored files during iteration. Apply the union of matching rules. Flag unknown executable boundaries for classification |
| Before implementing each behavior | Agent using TDD | Compare required IDs with registered mappings, real runner targets and discovered cases. Reuse effective tests. For each gap, [write the missing test](plan-project-onboarding.md#when-a-required-test-is-missing), connect it and demonstrate failure, then repair and rerun. A script name or empty skeleton provides no coverage |
| Local closure and CI | Native verifier and trusted CI job | Each independently computes the committed diff against the reviewed base and derives required IDs from trusted policy and accepted criteria. Run the full baseline plus selected checks, even without skills, hooks or an agent plan. Reject attempts to lower coverage by deleting a rule, case or result |

**Automation boundary.** The agent authors tests. The runner reports gaps and verifies evidence. CI never edits the candidate or calls a model to manufacture a passing result. A developer working without an agent gets the same missing IDs and repair commands. Semantic adequacy still requires review when no mechanical check can establish it.

**Rollout.** First report new gaps alongside existing gates. Once approved and activated, return a nonzero status for a demonstrated failure (`FAIL`) or insufficient evidence (`UNPROVEN`). Both prevent local completion and fail the required CI job. Merge blocking depends on separately configuring that job as a required check. Existing gates stay in force throughout.

### Separate property tests from fuzzing

**Current gap.** A disposable Makefile with both `property` and `fuzz` exposed only `make fuzz` through `verify-map.mjs`. For an untrusted JSON prompt, `run-policy-checks.mjs` selected that command under `property`. The probe emitted no typed results and failed as expected. `artifact-result.mjs` also rejects `fuzz` as an evidence kind. A neutral change to the synthetic submission module selected only unit and static checks. These observations explain why [project mappings](plan-project-onboarding.md#which-checks-run-and-why) and shared changes are both needed.

**Proposed shared changes under `~/.agents/scripts/trust-loop/`**

1. `routing.mjs` must distinguish generated valid inputs from malformed external input. Derive separate `property` and `fuzz` obligations in the deep stage. A declared `untrusted-input` boundary requires a full contract test and both deep checks even with a neutral prompt. Treat the contract as a named integration assertion. A `variable-input` transform requires property tests. Concurrency requires model and mutation checks, and external integrations require offline replay.
2. `verify-map.mjs` must discover both Make and npm targets. In `run-policy-checks.mjs` remove the `runners.fuzz ?? runners.property` fallback. Use distinct runners, or a combined invocation that produces separate proofs.
3. Add `fuzz` to `artifact-result.mjs`. Require `runner-result.mjs` and the project adapter to validate the correct class, exact expected assertion names, candidate and run. Preserve the native counts, seeds, corpus and reproducer alongside the typed evidence.
4. Update `tests/trust-loop/routing.test.mjs` and `enforcement.test.mjs` in the shared checkout. Replace the existing test expectation that `fuzz` serves as `property`. Test both present, either absent, swapped results, zero cases and a combined command missing one result. An old adapter cannot claim both classes from one receipt.

<details>
<summary>Implementation details for the proposed CLI and evidence checks</summary>

### CLI contract to implement

Expose three operations through the pinned shared runner. Each project can wrap them with its native commands.

| Operation | Trusted input and result | Failure control |
|---|---|---|
| Plan | Compute the diff and affected capabilities from Git. Combine trusted portable rules and repository policy. Emit canonical JSON with sorted IDs, seven layer decisions, required tests, reasons, seeds and authorized stages | Two runs on identical inputs must agree. A new unclassified boundary cannot produce an empty green plan |
| Run | Resolve allowlisted commands, execute without shell interpolation in an isolated environment and capture every attempt. Bind structured test results, cases, durations and hashes to the run | A fake success string, zero tests, missing child process or unsupported runner cannot prove execution |
| Verify | Independently reconstruct expectations from the base policy and actual candidate. Validate the plan, exact membership, freshness, results and correction ledger binding. Publish machine-readable mismatches and the next exact command | Removing a case from both the submitted plan and its results must still fail |

Proposed exit codes are 0 for a proved operation, 1 for a demonstrated violation and 2 for insufficient evidence or configuration. A successful planning command proves only that a plan was derived. Required checks with missing authority remain pending. Preserve existing entry points and gate semantics. Include the CLI version and digest in every receipt.

**Correction path.** Call `routeCorrection` from `correct-check.mjs` for each concrete correction. Require exact failure and passing controls, original and candidate revisions, check IDs and ledger references. Use `validateCorrectionFix` and `validateCorrectionEvidence` against real artifacts. Boolean fields alone cannot attest that tests ran. Exercise missing evidence, a skipped witness and a failure for an unrelated reason. Reuse the same enforcer for a later broad audit.

### Execution contract

- **Intake and edits.** Stop on plan-only requests. Reassess on corrections and changes to symbols, callers, schemas, prompts and both sides of renames. An unclassified executable boundary requires baseline checks and classification.
- **Execution.** Pin the shared logic for offline use. Native verification and trusted CI must recompute the required set even when hooks are absent. Keep focused runs diagnostic. Run the full suite for closure. Only reviewed policy can narrow the required set.
- **Evidence.** Bind each result to the base, candidate, policy, toolchain, fixtures, seed, command, test counts, attempts and artifact digest. Preserve failures through retries. Missing tools, skipped tests, timeouts, empty suites and stale models leave the claim unproven.
- **Reporting.** Record the risk, decision, rationale, check IDs and outcome for each layer. Separately mark quick, full, deep, replay, live, hosted and release as required, optional, excluded with reason or pending authority. A pass never authorizes spending or release.

</details>

## Target layout

```text
~/.agents/AGENTS.md              canonical shared instructions
~/.codex/AGENTS.md               → ../.agents/AGENTS.md
~/.codex/config.toml             Codex settings only
~/.claude/CLAUDE.md              imports @~/.agents/AGENTS.md once, then Claude preferences
~/.gemini/GEMINI.md              → ../.agents/AGENTS.md after separate client checks
```

Arrows denote relative file symlinks for the default home directories. Edit the source directly. Writing through a link changes instructions for everyone. Never append a client-specific section through a link.

| File | Migration decision |
|---|---|
| `~/.agents/AGENTS.md` | Merge the current global contract and shared engineering, Context7, workspace, evidence, handoff and authority rules here. Remove the old pointer and reconcile the existing “no particular workflow” language with mandatory safeguards. Keep tool selection flexible. Use native regression checks and required Playwright flows |
| `~/.agents/OPERATING-CONTRACT.md` | Retire after migrating all active readers and proving rule parity. If a transition alias is necessary, it points one way to `AGENTS.md`. Never import it back from the source. Test for loops and duplicate loads |
| `~/AGENTS.md` | Leave the Mac directory rules intact. They have a separate purpose |
| `~/.codex/AGENTS.md` | Back up the existing regular file. Classify every unique line before replacing it. [Codex discovery](https://developers.openai.com/codex/guides/agents-md/) uses the active `CODEX_HOME`. Verify that path first. For a custom home recompute and validate the target or leave it untouched |
| `~/.claude/CLAUDE.md` | Replace the old import with `@~/.agents/AGENTS.md` on its own line. Keep steering vocabulary, account selection, playbook and session preferences local. Test [external import approval and actual loading](https://code.claude.com/docs/en/memory). Inventory the separate `~/.claude/AGENTS.md` and preserve unique guidance until its readers are known |
| `~/.gemini/GEMINI.md` | [Gemini CLI](https://geminicli.com/docs/cli/gemini-md/) and [Antigravity](https://antigravity.google/docs/rules/) share this path here. Test each independently before switching. If either needs additional prose or rejects the link, retain a regular file with the verified fallback below. `agy` is installed. `gemini` was absent from PATH |

### Where Codex-only instructions go

1. **Settings** such as an enabled skill or tool option stay in their native configuration. Preserve the current TOML. The symlink installer has no permission to rewrite it.
2. **Codex-specific developer rules** may use the top-level [`developer_instructions` setting](https://developers.openai.com/codex/config-reference/) after explicit review. For example, a narrowly scoped convention for Codex diagnostics can live there. It loads at developer priority, above the user-level shared and project text. Never automatically promote existing preferences, permissions or project rules. Preserve an existing value and test the effective configuration.
3. **Ordinary client-only prose** that must remain at user priority requires a regular entry file. Keep a separate local source such as `~/.codex/client-notes.md`. Generate the entry from the canonical bytes plus the local notes, with source digests and checked boundaries. This is an installer feature to build. Codex does not automatically load that notes file. Refresh after either input changes, reject drift and preserve local edits. Use the same fallback for a client without reliable link or import support.

**Do not use `~/.codex/AGENTS.override.md` for additions.** A nonempty global override replaces the shared entry. Report shadowing and leave the override untouched. The default for this Mac is the direct link once all existing rules have a verified destination. Any unresolved prose keeps the original entry in place until the fallback works.

### Link verification and recovery

**Offline evidence, 20 December 2026.** Tested Codex CLI 0.179.0 with network access blocked, temporary `HOME` and `CODEX_HOME`, a synthetic trusted repo and unique markers. `codex debug prompt-input` renders JSON locally. Count marker occurrences by message role, without reading the files in a prompt. This tests CLI input assembly. It cannot establish model compliance, desktop behavior or another client's discovery.

| Isolated case | Observed result |
|---|---|
| Only `~/.agents/AGENTS.md` exists globally | Shared marker absent |
| Codex link, at project root and in a subdirectory | Shared and project markers each present once as user text |
| Add and remove synthetic `developer_instructions` | Codex-only marker appears once as developer text, then disappears. Both user markers remain |
| Change canonical marker and restart the diagnostic | New marker once, old marker absent |
| Add nonempty global override | Override present, shared marker absent |
| Regular entry containing shared text plus local notes | Both user markers present once |
| Work inside `~/.agents` itself as a trusted Git checkout | Shared text appears twice. A checkout-local `~/.agents/AGENTS.override.md` containing only tooling-specific guidance reduced it to one shared and one project marker |

**Special case for the tooling checkout.** Use that checkout-local override only on machines with verified global loading. Keep it machine-local and out of commits. Never overwrite an existing override. Test with the global link removed so doctor reports missing shared rules. Other repositories need no such override.

**Installer requirements to implement before cutover**

- Change `install.mjs` and restore together. Today preflight rejects symlinks and the installer writes to the proposed canonical file. Treat that source as read-only during link installation. Permit only the exact approved leaf links. Reject redirected parents, chains, loops, dangling links, unexpected targets and unowned collisions. Check file type with `lstat`, raw target with `readlink` and resolved identity against the approved regular file. Never write through a link.
- Back up original bytes, type, mode and link text where applicable. Record expected pre- and post-install identities. Stage replacements beside the destination and recheck ownership before atomic rename. A second run must make zero changes. Interrupt after each replacement and restore only unchanged managed entries. Preserve concurrent edits and the canonical source.
- Update `clients.mjs`, `doctor.mjs`, `discovery.mjs` and their tests together. Replace hard-coded legacy paths and phrase matching with resolved source checks. Separate a forced file-read challenge from automatic loading. Probe a fresh session with no hint about the source path. Require one shared marker, the right client and repo markers, no cross-client leakage and a demonstrated plan-only stop. Keep unavailable clients unproven and defer their cutover.

### Global skill paths

Keep shared skill directories in `~/.agents/skills/<name>/`. For each approved Claude skill use `~/.claude/skills/<name> → ../../.agents/skills/<name>`. Both [Claude](https://code.claude.com/docs/en/skills) and [Codex](https://developers.openai.com/codex/skills/) document skill folder symlinks. Preserve unrelated personal skills and existing links to other sources. Never replace the whole directory.

[Gemini CLI](https://geminicli.com/docs/cli/skills/) and [Antigravity](https://antigravity.google/docs/skills/) both document `.agents/skills` discovery. Check for same-name overrides, particularly `~/.gemini/config/skills` in Antigravity. Treat each client's manual-only behavior as unproven until tested. If a client ignores invocation restrictions, withhold the skill from its automatic catalog or use a separate explicit command. A shared folder can expose a skill even without a Claude link.

## What the agent sees today

I compared the actual Codex catalog in this session with 58 top-level `~/.agents/skills/*/SKILL.md` files, their `agents/openai.yaml` policies and `~/.codex/config.toml`. **50 shared skills were visible, five were explicit-only candidates and three were disabled.** Counts exclude project, plugin and system skills. The two catalog entries called `skill-creator` have different roots. Identify a skill by source and path as well as name.

Visibility means the client supplied a name and description. The router can recommend a skill, the agent can read it, and a runner can execute a test. Each is a separate observable event. A local file may still be readable when absent from discovery. Only this session's catalog was observed. Manual invocation, fresh-client selection, Claude, Antigravity and Gemini CLI still need individual probes.

### Automatic choices for ordinary work

Every row starts with `using-agent-skills` and the canonical global instructions. The following are the local shared router's choices, with project verification skills supplied as capabilities where indicated. These are recommendations from `deriveWorkflowPlan`. Actual invocation needs separate evidence.

| Request | Additional skills selected today | Proposed change |
|---|---|---|
| Plan only | `spec-driven-development`, `planning-and-task-breakdown`, plus `frontend-design` for UI | Stop before implementation, including for a reported defect in a planning request |
| Implement a feature | Both planning skills, `incremental-implementation`, `test-driven-development` | Keep. Reuse approved scope |
| Fix a bug | `debugging-and-error-recovery`, `test-driven-development` | Keep. Add the correction evidence requirement when applicable |
| “You missed a field” | `correction-guard`, `test-driven-development` | Use the bug route and enforce the correction in code |
| Missing verification setup | `bootstrap-trust-loop` | Run the existing dry-run and doctor directly. Require a setup request to write files |
| UI implementation | Applicable base route plus `frontend-design`, `playwright` and supplied verification skills | Resolve the project recipe from its declared capabilities, including relevant non-UI paths |
| Docs / closing work | `documentation-and-adrs` for docs. `code-review-and-quality` and supplied verification skills at closure | Keep. Verify executed evidence separately |
| “What does $correct mean?” | No additional skill | Explain only. Quoted commands never authorize work |

**Two reproducible gaps.** “The new parser missed a field” actually routes to `feature`, unlike “You missed a field”. Treat an observed failure as a correction when established from context. Preserve the plan-only stop and never infer approval from a phrase. Separately, feeding `['benchmark-checklist', 'no-comments', 'correct']` as `repoCapabilities.verifySkills` on closure returned the first two in `autoSkills`. This synthetic probe exposes a three-name denylist in `routing.mjs`. Actual client invocation remains unproven.

<details>
<summary>All 50 shared skills visible in this session, grouped by purpose</summary>

| Group | Names |
|---|---|
| Intake and planning | `using-agent-skills`, `interview-me`, `idea-refine`, `spec-driven-development`, `planning-and-task-breakdown`, `constraint-driven-development`, `context-engineering`, `doubt-driven-development` |
| Implementation and diagnosis | `incremental-implementation`, `test-driven-development`, `debugging-and-error-recovery`, `api-and-interface-design`, `source-driven-development`, `observability-and-instrumentation`, `deprecation-and-migration`, `bootstrap-trust-loop`, `correction-guard` |
| UI | `frontend-design`, `frontend-ui-engineering`, `web-design-guidelines`, `playwright`, `browser-testing-with-devtools` |
| Review and delivery | `code-review-and-quality`, `receiving-code-review`, `code-simplification`, `clean-code`, `security-and-hardening`, `performance-optimization`, `ci-cd-and-automation`, `git-workflow-and-versioning`, `shipping-and-launch` |
| Reference and other tasks | `architecture-diagram`, `codebase-analysis`, `context7`, `daily-activity-summary`, `documentation-and-adrs`, `find-docs`, `find-skills`, `quiz-me`, `skill-creator`, `xlsx` |
| Operations | `orca-cli`, `orca-computer-use`, `orchestration`, `volcengine-billing-and-cost-management`, `volcengine-cli`, `volcengine-feedback`, `volcengine-find-skills`, `volcengine-knowledge-search`, `volcengine-troubleshooting` |

</details>

### What the user should explicitly request

| Absent from this catalog | Current status | Recommendation and example |
|---|---|---|
| `create-verification-skill` | Manual only | Keep. “Create a verification recipe for this new app.” Reuse existing recipes |
| `maintain-verification-skill` | Manual only | Keep. “Audit the project recipe against current routes and journeys.” Routine map checks still run automatically |
| `benchmark-checklist` | Manual only | Keep for “Audit the claimed 30% speedup.” A measured budget still runs in code |
| `no-comments` | Manual only | Keep for an explicitly requested comment review. Preserve the native comment policy |
| `correct` | Manual only today | Retire. For “Audit repeated regressions”, explicitly scope a read-only history review using `code-review-and-quality` |
| `grill-me`, `grill-with-docs`, `grilling` | All three disabled in Codex. The first two also declare manual only | Leave disabled. Use `interview-me` for ordinary clarification. Do not advertise disabled commands |
| `accessibility-engineering` | Referenced by instructions or routing advice, absent here | Flag the missing reference. Keep native verification and Playwright. Do not assume a missing skill can be called manually |

The five manual-only candidates declare `disable-model-invocation: true` and `allow_implicit_invocation: false`. Test explicit selection in a fresh client before advertising a shortcut such as `$maintain-verification-skill`. A passing probe shows the intended file loaded on a direct request, no load on quotation or routine work, and no writes on an audit-only request. Generate a **user-facing command list** from validated registrations. Keep manual skills out of the automatic selection list. Filter again after merging repo capabilities and reassessing a diff. Disabled, retired, unknown and ambiguous sources must never be silently selected.

## Always-loaded context budget (implemented 20 December 2026)

Before the change, every session paid for the entry files plus the skill catalog whether or not the task needed them.

| Loaded every session | Before | After |
|---|---|---|
| Claude (`~/.claude/CLAUDE.md` + imported shared rules) | 11,099 bytes (5,430 + `OPERATING-CONTRACT.md` 5,669) | 7,675 bytes (2,467 + `~/.agents/AGENTS.md` 5,208) |
| Codex (`~/.codex/AGENTS.md`) | 6,800 bytes, regular file | 5,208 bytes, link to `~/.agents/AGENTS.md` |
| `~/.claude/AGENTS.md` | 6,361 bytes, unread | removed (archived) |
| Skill catalog | ~22,000 description characters | unchanged (trim not started) |

1. **Core stays loaded** (`~/.agents/AGENTS.md`, budget 6,800 bytes, enforced by `context-budget.test.mjs`): intake routing, discovery, plan-first, protected branches, red-green, correction layer, two-speed checks and the blocking gate, isolation and secrets, size limits, binary rubrics, no self-grading, authority, autonomy and stops, reporting, workspace paths.
2. **Read on demand:** `~/.agents/docs/closure.md` (seven-stage policy, coverage rules, correction ladder, evidence and grading) and `~/.agents/docs/engineering.md` (code, UI, workflow, delegation, knowledge, Context7 via `find-docs`, recurring-regression review). The core names each file with its trigger.
3. **Dropped:** the stale `qa` skill line, the Matt-route sentence and duplicated workflow lines.
4. **Skill catalog** trim: still proposed.
5. **Parity:** `docs/agents/rule-inventory.json` lists 53 prior rules with their new home; Codex and Claude entry lines are classified in `docs/agents/*-line-classification.json`.
6. **Cutover done** for Codex and Claude; Gemini and Antigravity read the `OPERATING-CONTRACT.md` alias until probed.

Acceptance (binary): Yes if each client's always-loaded entry bytes ≤ budget; Yes if a fresh session in each client names the blocking-gate rule without opening other files; Yes if a closure task reads `closure.md`; Yes if no rule present before is missing from the union of core and on-demand docs (diffed by line classification).

## Skill migration decisions

| Action | Skill | Where the work goes and how to prove parity |
|---|---|---|
| **Remove stale references** | `qa` | Already absent from the shared catalog. Drop the requirement in `~/.codex/AGENTS.md` and `~/.claude/AGENTS.md` during migration. Exclude it from installation, routing and the manual menu. Verify a regression request still selects native checks and applicable Playwright journeys. |
| **Remove** | `bootstrap-trust-loop` | Preserve `bootstrap.mjs --dry-run` and `doctor.mjs`. An empty fixture proposes missing records, approved setup is idempotent and a configured project proposes zero. Preserve existing files, hooks and maps |
| **Remove** | `correction-guard` | Debugging + TDD own reproduction. `correct-check.mjs` selects the safeguard. Require the adapter to bind an existing ledger entry to an executed case. Add proof of the expected old failure and passing controls. A skipped witness must block closure |
| **Remove** | `correct` | Keep recurrence analysis as an explicitly scoped review. Group at least two independent occurrences from history, reverts, findings or ledger rows, cite each, rank by frequency and name the missing enforcer. Only approved repairs change code, one class per commit with a historical witness. One new correction still gets a regression check immediately |
| **Restore upstream** | `using-agent-skills` and other locally modified Addy skills | Move the custom trigger table into shared policy and installer tests. Compare pinned upstream digests and behavior before switching. Preserve unrelated edits. Do not fork Addy's TDD, debugging or review skills |
| **Keep** | The four manual tools remaining after `correct` retires, `playwright` and remaining visible skills | No new automatic triggers for workspace, provider, interview or audit tools. Reuse the project recipe |
| **Add now** | No new `SKILL.md` | Extend the shared selector and evidence validators. Keep individual test techniques in code. The proposed `eval` skill belongs to [Session 2](plan-eval-workflow.md) |
| **Defer** | Pstack `create-formal-verification-skill` | Do not install now. Optional manual tool for authoring a new verifier |
| **Defer** | Pstack `maintain-formal-verification-skill` | Do not install now. Optional manual tool for auditing an existing verifier after code changes |

**Cutover target with the same inventory** is 48 visible shared skills, four manual-only candidates, three disabled and three retired. Keep retired copies and their source records outside discovery. Remove only owned links after testing the replacement. In particular, `install.mjs` currently recreates Claude links for bootstrap and guard. Change its link list, `routing.mjs`, canonical instructions, client references and tests together. Verify reinstall cannot resurrect either skill or leave a broken link to `correct`.

## Safe rollout

In the separate shared checkout, `git -C ~/.agents diff HEAD -- skills/using-agent-skills/SKILL.md` shows a locally inserted routing table inside [Addy's router](https://github.com/addyosmani/agent-skills/blob/main/skills/using-agent-skills/SKILL.md). Git history identifies an installation at `0d27e4c`. The working tree contains other pre-existing edits and deletions. Preserve local differences until their ownership is established.

**Conflict rule.** Preserve stricter permissions and unique project obligations until equivalent controls pass. Flag missing references and differences in authority, scope or trigger.

### Migration order

The shared rules and portability tests come first. Apply the following client migration separately from per-repository gate activation. Require two real repository pilots before retiring skills or making new gates mandatory.

1. **Inventory** resolved paths, import chains, owners, digests and all references to the old contract. Map each existing rule to its surviving owner and test. Use an isolated shared checkout. Protect unrelated changes, personal settings and unique restrictions.
2. **Prove parity** against the pinned Addy distribution. Move custom triggers into shared tooling. Test neutral and misleading prompts, renames, new boundaries, manual-only skills and unauthorized release requests.
3. **Prepare the canonical file** and exercise the installer, diagnostics, failure cases and rollback in temporary homes. Check a modified upstream file and an unrelated user edit. Keep the old contract available during migration. Never reset the dirty shared checkout.
4. **Probe each client** using the [instruction-file evaluation cases](plan-eval-workflow.md) and [project setup](plan-project-onboarding.md). Record the loaded source, active configuration, transcript and actual check selected from the root and a subdirectory. Use fresh authorized sessions. Test Gemini CLI separately from Antigravity.
5. **Switch only verified entries** after review of the migration table and recovery manifest. Retire old files and skills after their replacements pass and no active readers depend on them. Keep backups outside discovery paths. Restore affected entries on drift.

Run the existing offline checks in the isolated shared checkout, then repeat with the proposed installer and newly added negative controls.

```sh
git -C ~/.agents status --short
git -C ~/.agents diff HEAD -- skills/using-agent-skills/SKILL.md
(cd ~/.agents && node --test tests/trust-loop/*.test.mjs)
```

### Review criteria

- [ ] With no test hints, an approved change to an unmapped decoder triggers classification and, once classified, creation of missing property and fuzz cases. The same planning-only request produces a gap report with no writes.
- [ ] With no agent or hooks, local verification and CI independently reject a candidate that removes a required check from both its policy and results. Restoring the executed case allows a pass. Running again creates no duplicate tests.
- [ ] Every Addy-owned file and reference matches its pinned source. A one-byte local override and an ambiguous duplicate in a managed route both fail verification.
- [ ] Every removed rule has one surviving owner and a passing behavior check. No client-specific permission is weakened.
- [ ] Repeat install and restore preserve user changes. Each client has separate evidence for actual discovery, automatic routing and refusal of unauthorized actions.
- [ ] With Pstack absent, the same six shared rules pass positive controls and reject negative controls in both fixture projects. Changing repository paths or command names requires only adapter edits.
- [ ] No new custom skill duplicates a working check. Any unproven client remains explicitly listed before migration.

### Checks run during planning

The existing installer, discovery, bootstrap, doctor and routing tests passed 16/16 in the shared working tree over `20bf647`. They cover the existing templates. These results do not validate the proposed migration, live client loading or gate activation.

```sh
(cd ~/.agents && node --test tests/trust-loop/{bootstrap,install,clients,verify-skills,routing,doctor}.test.mjs)
```
