# Session 1 · Skills and verification

**Planning only · 20 December 2026.** [Session handoff](handoff-evaluation-plans.md). This draft proposes changes to shared tools and repositories. It does not authorize installation, global edits, live calls or gate activation.

## Which plan should I open?

| I want to… | Open | Where the work happens |
|---|---|---|
| Change global instructions, skill visibility or automatic routing | [1A · Global instructions and skills](plan-global-verification.md) | Shared tooling in `~/.agents`, then managed client entries |
| Onboard a new or existing repository | [1B · Project onboarding](plan-project-onboarding.md) | [Where checks live](plan-project-onboarding.md#where-does-this-live) and [when to run PBT, fuzzing and other tests](plan-project-onboarding.md#which-checks-run-and-why) |
| See how one actual defect goes through the workflow | [Tutor worked example](tutor-verification-example.md) | Existing Tutor QA, including the voice regression, property tests and Bombadil pilot |

## Decisions for review

**[Detect risks, create missing tests and enforce coverage](plan-global-verification.md#automatic-detection-test-creation-and-enforcement).** For approved implementation, the agent must [fill gaps in the same change](plan-project-onboarding.md#when-a-required-test-is-missing) without waiting for you to name a technique. Local verification and CI independently derive requirements from the diff. After activation, missing or failed evidence blocks completion. Today this is only partially automated.

**Maintain one source per scope.** Edit shared workflow rules in `~/.agents/AGENTS.md`. Link Codex and the Google clients to it after verification. Claude imports it. [Client-only instructions](plan-global-verification.md#where-codex-only-instructions-go) stay separate and retain their intended priority. In a new project edit `AGENTS.md` and import it from `CLAUDE.md`. Use a project `GEMINI.md` import only where needed. Tutor keeps its existing `CLAUDE.md` as the source because a review tool reads that file directly.

**Keep one copy of each skill.** For new projects put the recipe under `.agents/skills/` and link the individual skill from `.claude/skills/`. Tutor already shares its recipe in the opposite direction. Either way, both paths resolve to the same source.

**Retire three wrappers after proving parity.** Replace `bootstrap-trust-loop`, `correction-guard` and `correct` with existing commands, automatic correction checks and explicitly requested history reviews. Remove stale references to the already absent `qa` skill. Keep native regression checks, Playwright and `verify-tutor`.

**Implement in this order**

1. **Global first.** Implement the [six Pstack methods](plan-global-verification.md#what-to-borrow-from-pstack) as shared executable rules. Pass the [portability check](plan-global-verification.md#portability-check-before-project-work) on disposable npm and Make projects, then pin the tested version. Defer installation of both formal-verification skills.
2. **Tutor next.** [Bind the shared rules to Tutor](tutor-verification-example.md#apply-the-shared-rules-to-tutor) and run in report-only mode. Keep application paths, test cases and commands in the repository.
3. **Port to a second stack.** Reuse the same version through [1B](plan-project-onboarding.md#3-connect-the-native-runner). Change the adapter and native tests only. Demonstrate a caught defect and rejected missing evidence in both real projects before retiring skills or activating new gates. Existing requirements remain in force.
