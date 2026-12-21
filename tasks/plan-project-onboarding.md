# 1B · Onboard a project to shared verification

[Session 1 overview](plan-skills-and-enforcement.md) · [Global setup](plan-global-verification.md) · [Tutor worked example](tutor-verification-example.md)

**Goal.** The same change must select the same checks for an agent, a contributor or CI in a clean checkout. [Who owns each part](#where-does-this-live) · [Fuzzing, PBT and other checks](#which-checks-run-and-why) · [Python example](#example-of-an-enforceable-selection)

**Start with the verified [1A runner](plan-global-verification.md#portability-check-before-project-work).** Read-only discovery can run today. Before implementing a project adapter, pin the revision and schema that passed the shared fixtures. Use the [same six rules](plan-global-verification.md#what-to-borrow-from-pstack) in every repository. New portable checks go through 1A first.

## Where does this live?

**Onboarding is a shared procedure. Each project owns its tests.** The `verify-<project>` skill tells an agent how to drive the project and inspect results. The repository must still select, execute and verify checks when no skill is loaded.

| Responsibility | Location | Status |
|---|---|---|
| Start discovery | `~/.agents/AGENTS.md` | [Planned global entry](plan-global-verification.md). On a new repo, look for the native verification command and policy. If missing, run step 1. A planning request stops at diagnosis |
| Explain and scaffold onboarding | `~/.agents/scripts/trust-loop/README.md`, `bootstrap.mjs` and `doctor.mjs` | These exist. Publish the reusable steps from 1B in that README and update the templates. No new onboarding skill. Other projects should never have to read Tutor’s `tasks/` |
| Derive risks and validate results | `~/.agents/scripts/trust-loop/{routing,verify-map,run-policy-checks,runner-result,artifact-result}.mjs` | Partial today. [Separate fuzzing from PBT](plan-global-verification.md#separate-property-tests-from-fuzzing) before relying on these checks. Ship a reviewed, pinned version for CI |
| Define the app and how to drive it | Repo `AGENTS.md` and `.agents/skills/verify-<project>/SKILL.md` | Project instructions hold invariants and commands. The skill holds launch, test data, actions, evidence and cleanup. The Claude path points to the same recipe |
| Bind shared rules to local tests | Repo `verification/policy.json` or a reviewed native equivalent | Proposed. Declare paths, capabilities, dependencies and the native cases that satisfy each requirement. The shared runner computes minimum coverage. Projects may add stricter checks |
| Create missing tests | Implementing agent in the target repo, using existing TDD and debugging skills | [Proposed automatic duty](plan-global-verification.md#automatic-detection-test-creation-and-enforcement) on every approved change. The runner identifies gaps and the agent writes executable cases |
| Execute and enforce | Repo `tests/`, `scripts/verify.py`, `Makefile` and existing CI workflow in the Python example | Proposed. Tests contain generators, assertions, models and fixtures. The runner checks results against policy and writes ignored `verification/runs/<run>/` artifacts |

**Tutor today** uses [`verify-tutor`](../.claude/skills/verify-tutor/SKILL.md) for instructions, [`steps.ts`](../qa/src/steps.ts) for commands and [`verify.ts`](../qa/src/verify.ts) for execution. The [seeded property tests](../shared/src/phase2-properties.test.ts) and [voice model](../backend/src/voice/relay-model.test.ts) already run in Vitest. The proposed `qa/src/check-policy.ts` and `qa/src/check-evidence.ts` would connect the diff to required cases. No separate `pbt`, `fuzz` or `qa` skill is needed.

## 1. Inspect before writing

Run these existing commands from the target repository on a machine with the shared tools. They inspect setup. A failed doctor in a new repository gives a list of gaps.

```sh
git status --short --branch
node ~/.agents/scripts/trust-loop/bootstrap.mjs --repo "$PWD" --dry-run
node ~/.agents/scripts/trust-loop/doctor.mjs --repo "$PWD"
```

Record existing instruction files, nested overrides, native commands, CI, verification recipes, feature map, corrections and accepted criteria. Check each detected path and note missing, conflicting or nonstandard locations. Reuse existing records. Diagnose automatically, then write only within approved setup work on an owned branch.

**Current limitation.** `bootstrap.mjs` currently proposes a `CLAUDE.md` source, an `AGENTS.md` pointer and a `.claude/skills/verify-…` skeleton. It does not implement the following layout, create real checks or wire CI. Extend its templates and tests before applying the new default. Verify both entry files, the optional Gemini import, the recipe and the link in the dry-run manifest. Keep existing repositories on their established layout when it works.

## 2. Establish one project source and one recipe

### New repository

```text
AGENTS.md                                  maintained project rules
CLAUDE.md                                  one line importing AGENTS.md
GEMINI.md                                  optional Gemini CLI import
.agents/skills/verify-orders/
    SKILL.md                               launch, doctor, drive, evidence, cleanup
    features/README.md                     capability index or link to the existing map
.claude/skills/verify-orders                symlink to ../../.agents/skills/verify-orders
verification/
    policy.json                            reviewed mapping from risks to checks
    feature-map.md                         only if no map exists
    corrections.md                         only if no ledger exists
    criteria.json                          only if no criteria registry exists
```

Use the stable project name, such as `orders`, even in a worktree with a different directory name. Keep `AGENTS.md` short. State the domain invariant, quick and full commands, evidence location, actions needing permission and links to the map and recipe. Never point a committed file at a developer's home directory.

- **Claude.** Check in `CLAUDE.md` with `@AGENTS.md` on its own line. Add only genuinely Claude-specific instructions below it. [Claude documents this import](https://code.claude.com/docs/en/memory#share-one-file-with-other-coding-tools). Prefer the import for instruction files. It also works where Git symlink support is disabled.
- **Gemini.** If targeting a default [Gemini CLI](https://geminicli.com/docs/cli/gemini-md/) installation, check in `GEMINI.md` containing `@./AGENTS.md`. Omit it when the client already loads `AGENTS.md` directly. For Antigravity alone start with `AGENTS.md`. If both clients use the repo, probe for duplicate loading before selecting a layout. Do not change anyone's global settings during onboarding.
- **Skills.** Keep the real recipe under `.agents/skills/` for [Codex](https://developers.openai.com/codex/skills/), [Gemini](https://geminicli.com/docs/cli/skills/) and [Antigravity](https://antigravity.google/docs/skills/). Use an individual relative folder link for [Claude](https://code.claude.com/docs/en/skills). Commit the link with the target. If links are unavailable, generate the Claude recipe and its referenced assets from the source and check parity on every update. A plain text path is insufficient for skill discovery.

<details>
<summary>Example of creating a Claude skill link in a new repo</summary>

Example for an approved new setup **after** authoring the real recipe. Run from the repo root. The command refuses an occupied destination, including a dangling link.

```sh
(
  set -eu
  src=.agents/skills/verify-orders
  dst=.claude/skills/verify-orders
  for dir in .agents .agents/skills "$src" .claude .claude/skills; do
    test ! -L "$dir" || exit 1
  done
  test -f "$src/SKILL.md"
  if test -e "$dst" || test -L "$dst"; then
    echo "Existing skill path requires inspection" >&2
    exit 1
  fi
  mkdir -p .claude/skills
  ln -s ../../.agents/skills/verify-orders "$dst"
  test "$src/SKILL.md" -ef "$dst/SKILL.md"
)
```

This illustrates first creation. The installer should treat an already-correct link as a no-op, refuse unexpected targets or symlinked parent directories, and verify every resolved path remains inside the repo. Test a fresh clone and check Git mode `120000` for a tracked link.

</details>

### Existing repository, including Tutor

Read both files and inspect tools that parse them before changing the direction of a reference. Never create reciprocal imports. Preserve nested or client-specific rules. Resolve both skill paths to their real target before proposing a new recipe.

Tutor keeps [CLAUDE.md](../CLAUDE.md) canonical. [AGENTS.md](../AGENTS.md) directs the agent to read it. [The review CLI](../qa/src/review-codex-cli.ts#L84) extracts the Non-negotiables section directly from committed `CLAUDE.md`. Replacing that file with an import would silently remove those rules from review. Keep `.claude/skills/verify-tutor` as the real folder and `.agents/skills/verify-tutor → ../../.claude/skills/verify-tutor` as the tracked link. Probe Gemini separately before adding a Tutor `GEMINI.md`. If required, import `@./CLAUDE.md` directly. Verify Codex actually reads the linked source.

## 3. Connect the native runner

For a new app, populate the project recipe with real temporary storage, startup and health checks, one user journey, exact assertions and cleanup. Use `create-verification-skill` or `maintain-verification-skill` only on explicit request. Test automatic discovery of the finished `verify-<project>` recipe in each supported client. A skeleton cannot prove execution.

1. Pick one visible journey and one expensive failure. Give each an observable pass condition and a deliberate failure. Link them to the existing feature map and accepted criteria.
2. Map paths and symbols to capabilities and consumers. For example, declare a decoder as an untrusted input boundary. The shared selector derives property and fuzz obligations even when their local tests are missing. Reuse existing code-based policy where available.
3. Bind each ID to a native command and a result parser. Keep named assertions, candidate revision, fixture hashes, seed, attempts and timestamps. Require evidence from the actual process. The portable runner expects structured `trust-loop/check-v1` results. A native adapter must translate real results and reject missing, skipped, duplicate or stale assertions.
4. Call the pinned shared runner from local verification and CI using the trusted base policy. Never require `~/.agents` in CI. Recompute requirements from the diff even when the agent never ran the planner.
5. Run the comparison in report-only mode first. Show expected, launched, completed and missing checks. Current gates stay in force. A quick run helps iteration. Only a clean full run can support closure, with independent review where required.

### Which checks run, and why?

Before wiring the runner, classify each changed boundary. **Apply every matching row.** For example, a JSON decoder needs both property-based testing (PBT) of valid values and fuzzing of malformed inputs. A retry-only change can require a state model and replay without touching the decoder. Preserve the repository's full baseline in either case.

| Trigger | Check, location and proposed Python target | What must be observed |
|---|---|---|
| Every code change | Static analysis and architecture checks in `scripts/check.py` via `make check`. Unit and integration cases in `tests/test_submit.py` via `make test` | Forbidden imports fail. A real persistence adapter writes the expected rows to a temporary database |
| Variable inputs, normalization or batches | **PBT** in `tests/test_properties.py` via `make property`. Start with seeded generators in unittest, optionally Hypothesis. TypeScript can use Vitest and fast-check | Generate valid requests and retries. For accepted orders, stored keys equal the distinct accepted keys, regardless of duplicate deliveries. Save seed, count, invariant and reduced failure |
| Untrusted bytes, JSON or external payloads | **Fuzzing** in `tests/test_fuzz.py` via `make fuzz`. Mutate a synthetic corpus in `tests/corpus/orders/` under size and time limits | Try invalid UTF-8, truncated JSON, wrong field types and overlong keys. Invalid requests must produce a controlled rejection and zero writes. Valid controls must still succeed. Retain corpus hash, mutation count, seed and reproducer |
| Retries, concurrency or cancellation | Model-based tests in `tests/test_model.py` via `make model`. Enumerate bounded event sequences against a simple independent oracle | Record actions, bound, visited count and shortest failing schedule. Compare observable results after each event. Escalate an unresolved ordering question to a separate formal model only when justified |
| Critical guard or regression | Targeted **mutation testing** in `scripts/mutate.py` via `make mutate`. Tutor uses Stryker and targeted variants | Remove deduplication in an isolated copy. The named duplicate-order assertion must fail. A compile error, timeout or unrelated failure cannot count as a kill |
| Provider protocol or incident | Contract tests and offline **replay** in `tests/test_replay.py` via `make replay` | Replay named synthetic responses twice. Check response shape, call count, order and final effects. Empty recordings are unproven |
| Replacement algorithm or stable output | Differential or golden tests via `make test` | Compare to an independent reference or a reviewed snapshot. Surface the first difference. Never refresh expected output automatically |
| User-visible journey | Playwright via `make e2e` for web projects. [Bombadil](tutor-verification-example.md#where-fast-check-and-bombadil-fit) optionally explores browser actions | Require mapped desktop and mobile assertions and traces. Convert a reproducible discovery into a fixed regression. Headless services can exclude this row with a reason |

The project implements these **proposed targets**. Use the repo's existing equivalents first. The initial Python pilot can use fixed seeds, a bounded corpus and isolated source variants without new dependencies. Random exploration is extra. Keep failing examples as deterministic regressions.

### When a required test is missing

Run this loop during approved onboarding and on every approved behavior change. A planning-only request stops with the gap report. No special skill invocation or testing keyword is required.

1. **Detect.** Compare the selected IDs with the test registry, the runner's discovered cases and the changed behavior. Report each missing mapping, target or case with its source path, reason, expected assertion and rerun command. A test covering another decoder cannot satisfy this one.
2. **Create or extend.** Reuse the nearest effective suite. If coverage is absent, the agent writes the missing cases, synthetic fixtures, generators or model and registers the exact case names in the same change. Wire missing targets through existing approved tooling. If a new dependency or policy change needs authorization, keep the gap visible and continue independent work.
3. **Prove sensitivity.** Run the new case before the fix and capture the expected failure. For a coverage-only gap in already-correct code, break the relevant guard in a disposable copy and show the assertion catches it. Keep a passing control. A setup error, stub or test that never exercises the boundary cannot satisfy the requirement.
4. **Recheck.** Run the focused targets, preserve any reduced failure as a regression, then recompute against the final diff. If the change introduces another risk, repeat the loop. Run full verification on the clean candidate. CI checks the same obligations independently and reports omissions without writing code.

**Worked example.** A neutral request changes `orders/decode.py`. The contract test passes, the property suite covers only submission and no fuzz target exists. The proposed planner reports two gaps.

| Missing ID | Agent action without another prompt | Proof required |
|---|---|---|
| `orders.decode.property` | Extend `tests/test_properties.py`. Generate valid requests with distinct keys. Check that decoding preserves each key. Run `make property` | A variant that truncates keys fails. Record the seed, count and reduced example |
| `orders.decode.fuzz` | Add `tests/test_fuzz.py`, a small synthetic corpus and `make fuzz`. Mutate bytes and field types under resource limits | A variant accepting an overlong key fails. Malformed requests produce no writes and a valid control succeeds |

The next run reuses both cases. If a contributor bypasses the agent and submits only the decoder change, the active gate reports both missing IDs and blocks completion.

### Example of an enforceable selection

This proposed Python adapter excerpt supplies local facts and test bindings. Global rules own the risk-to-check decisions. Resolve IDs only through reviewed native targets. The example omits command definitions and case metadata for brevity.

```json
{
  "capabilities": [
    {
      "id": "decode", "paths": ["orders/decode.py"], "risks": ["untrusted-input"],
      "checks": {"contract": "orders.decode.contract", "property": "orders.decode.property", "fuzz": "orders.decode.fuzz"}
    },
    {
      "id": "submit", "paths": ["orders/submit.py"], "dependsOn": ["decode"],
      "risks": ["variable-input", "concurrency", "external-integration"],
      "checks": {"integration": "orders.submit.integration", "property": "orders.submit.property", "model": "orders.submit.model", "mutation": "orders.submit.mutation", "replay": "orders.submit.replay"}
    }
  ]
}
```

Changing only the decoder selects both decoder checks, its contract and the affected submission behavior through `impact.coverage`. Changing both files takes the union plus the baseline. Removing the local `fuzz` binding must produce a gap. A single `make property` can run both properties, but it must report both names. Keep `deep-property.json` and `deep-fuzz.json` separate. Use `make check-fast` while editing and `make verify` for full verification through `scripts/verify.py`.

**Porting test.** Rename the two modules and change the native runner. Update only paths, dependency mappings, case IDs and result translation. Repeat the shared controls with an empty home. The same capabilities must select the same minimum obligations and produce the same verdicts. If the port requires branching on the repository name in shared code, fix the shared interface before continuing.

## 4. Prove portability with a second stack

**Proposed Python orders pilot.** Use an authorized non-Tutor project with an order submission boundary, or start with a disposable Python fixture until a suitable repo is selected. A fixture alone cannot demonstrate rollout in a second real project. No real orders, credentials, provider calls or new dependencies are required for the initial fixture.

A user asks to retry submissions after timeouts. A change to `orders/submit.py` selects the following work even if the prompt never mentions testing. If the fix also touches `orders/decode.py`, run both decoder checks from step 3.

| When | Action and observable evidence |
|---|---|
| Before the fix | A fake provider accepts a request and loses the acknowledgement. Retry the same request. Show two persisted orders on the broken variant and one on the repaired variant. Two distinct requests must still create two orders |
| While designing | Give one module ownership of submission and reuse a stable request key. Use the project's type checker and an import check to catch callers bypassing the boundary. Remove the guard in a disposable copy and require the duplicate-order assertion to fail |
| On each edit | Run `python3 -m unittest tests.test_submit` in the proposed fixture. Generate repeated and distinct keys. With a fake clock, enumerate accepted, lost response, retry and late acknowledgement schedules up to a declared bound. Compare persisted state to an independent set of accepted keys |
| Before closing | Replay the failing schedule twice. Retain the event order, retry count and final rows. Exercise the real persistence adapter against a temporary database. Verify that the runtime retry limit produces a recoverable outcome. Review whether the message gives a safe next action |
| In CI | Run the same proposed `make verify` command with a clean home and no hooks. Drop the retry witness, replay an old report and try an empty suite. Each must prevent a verified result. A reviewer cannot waive an omitted case |

Require full, bounded deep checks and offline replay for this change. Quick is optional. Exclude browser tests for a headless service with a recorded reason. Live, hosted and release actions require their own authority. Add an external formal model only if a specific concurrency question survives the bounded checks. The [Tutor example](tutor-verification-example.md) shows the equivalent decisions for a TypeScript browser app.

## 5. Decide whether onboarding is complete

- [ ] An empty project gets one recipe and one set of records. An existing project preserves its custom paths and rules. A second run produces no changes, even in a renamed checkout.
- [ ] A fresh authorized session for each supported client sees the same domain invariant and one recipe. Prove the intended check ran. Missing clients remain unproven.
- [ ] A decoder change selects both PBT and fuzzing. Removing either result, replaying a property result as fuzz evidence or submitting zero cases prevents a verified outcome.
- [ ] Start with the two gaps in the [decoder example](#when-a-required-test-is-missing). An authorized agent creates and wires both cases without a testing prompt, demonstrates the intended failures and passes the repaired controls. A repeat run adds no duplicate cases.
- [ ] A deliberate defect fails for the correct reason. Removing a case from both plan and evidence is caught. A clean checkout without home configuration can run the native command.
- [ ] Tutor and a different real project pass these controls before declaring portability. Obtain independent review and owner approval before activating new gates.
- [ ] Rollback restores the previous reviewed policy and owned links, retains failed reports and preserves concurrent edits. Removed coverage stays visible as unproven.
