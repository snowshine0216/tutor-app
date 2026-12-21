# Tutor verification · Fix reading and geometry history with executable guards

[Session 1](plan-skills-and-enforcement.md) · [Shared rules](plan-global-verification.md) · [Project adapter](plan-project-onboarding.md) · [Tutor eval casebook](tutor-eval-casebook.md)

**Plan for Tutor `e89348e` · 21 December 2026.** Make the repository supply the relevant context before an agent edits code. Use the first three product fixes to prove discovery, implementation and regression protection together. Retire `docs/qa/corrections.md` and the parallel hand-maintained case list when the code guards cover their obligations. No generated Markdown ledger or replacement incident log. Git retains the old descriptions.

This is a plan revision. The checks below describe proposed implementation unless marked observed. New product tests run with their fixes. Pilot the additional verification policy in report-only mode before owner-approved activation. Keep all current gates. No live spend, family data access, baseline edits, new dependencies or deployment.

[Automatic discovery](#automatic-context-discovery-before-editing) · [First three fixes](#first-three-fixes) · [Change-based test selection](#select-acceptance-and-regression-tests-from-the-blast-radius) · [87 sub-feature contracts](#acceptance-and-regression-coverage-for-all-87-sub-features) · [Delivery](#delivery-and-ci-acceptance)

## Automatic context discovery before editing

**Acceptance goal.** Start a fresh session on a clean checkout with a request such as “Fix 下一题 in 拍照读题.” Before the first write, the agent receives the relevant product rule, the code that owns it, the effects on other features, a failing example and the nearby behavior to preserve. No one has to name a skill, find the right feature guide, run a lookup command or remember a regression ID. Test selection and context discovery share the [same impact graph](#select-acceptance-and-regression-tests-from-the-blast-radius).

### What starts discovery

| When | Automatic action | Evidence |
|---|---|---|
| Task starts or resumes | The repository's agent entry point resolves the checkout, base, task and available scope hints. Use accepted criterion IDs, feature IDs, paths, symbols and known UI labels to locate candidates. With no unique match, show a small set of candidates and refine as paths become available. Preserve read-only intent. | A clean tree with no diff still produces relevant context. A vague request never silently selects one unrelated feature. |
| A target is opened or a write is proposed | The client adapter passes the intended paths to the repository resolver **before executing the write**. Include every target in a patch, both sides of a rename, deletes and newly created files. Resolve from the current source and the reviewed base even if the file will disappear. | An agent-visible message precedes the first mutation. If a client cannot deliver context on the same call, return the guidance first and retry through its supported mechanism. |
| Scope changes | On a new target, changed dependency, task correction, branch switch or resumed session, recompute against planned paths plus the worktree. Show newly affected rules and invalidated assumptions. Reconcile actual writes after tool completion, including files created by generators. | Adding an attempts write to a reading edit brings in history and persistence controls before that new edit. Repeated reads with unchanged inputs do not flood the session. |
| Local check or CI starts | Invoke the same resolver automatically from `check:fast` and [full verification](../qa/src/verify.ts). Local iteration includes new nonignored files. CI uses the trusted base and committed candidate, ignores supplied scope hints and reconstructs obligations from scratch. | With hooks disabled, the same committed change still selects the same required checks. CI verifies coverage independently of agent delivery. |

**Repository implementation.** Add a pure resolver under `qa/src/context/` and a thin local command for clients, verification and diagnostics. Feed a hypothetical change set into the same pinned planning logic used for actual changes. Keep provisional targets distinct from observed changes. Never edit files just to make the planner see a target. The proposed `npm run context -- web/src/reading/ReadButton.tsx` reproduces what the automatic entry point supplied. It is optional for debugging.

**Delivery boundary.** Extend the [existing Claude integration](../.claude/settings.json) alongside its [permission guard](../qa/src/hooks/claude-pretool.ts). Preserve deny and ask decisions before resolving allowed targets. For Codex and other clients, provide a repository-managed launch or tool adapter that sends the same output through a verified client interface. When no pre-write event is available, use a managed editing entry point that resolves targets before dispatch. Treat opaque shell writes as unknown scope unless their targets can be established. A post-write scan can recover missed dependencies but cannot prove prior delivery. Track each client and write mechanism separately. An unmanaged session without an integration remains UNPROVEN for automatic delivery. Git hooks, a saved file and an instruction to read it cannot establish that an agent received context.

### What the agent receives

Build a short, deterministic brief from the task, source and executable contracts. Include direct callers, affected consumers across protocol and storage boundaries, relevant types and guard locations, one matching implementation example, acceptance and regression assertions, known gaps and exact focused commands. Cite each rule by path and symbol or criterion. Mark the difference between current behavior, an approved change and a proposal. Surface conflicts instead of silently adopting whichever description was read last.

| First target | Required context before editing | Counterexample the agent must see |
|---|---|---|
| [ReadButton.tsx](../web/src/reading/ReadButton.tsx) | Follow ReadAlong → reader completion → voice start. Include `j11-auto-mode`, `j11-audio-owner`, `j11-voice-question`, `j11-turn-actions`, [T105 A1](../docs/SPEC-reading-worksheet-regressions.md#acceptance-criteria), the existing interruption test and fix A's proposed exception. | Resuming after 下一题 must preserve the ordinary same-question stop, auto-off and stale-completion protections. |
| [Remember.tsx](../web/src/reading/Remember.tsx) | Follow the review route, server receipt, reducer and all three render sites. Include `j11-first-answer`, `j11-english-fills` and fix B. | A successful manual save becomes automatic after returning to the question. A failed save must never show success. |
| [question.ts](../backend/src/memory/question.ts) | Follow repeat matching through attempts, summary, history, dashboard and deletion. Include `j9-dashboard`, `j12-select`, `j14-single`, `j14-bulk` and fix C's proposed visual identity. | Two different figures with the same text must stay distinct while rechecking the same question still counts once. |

Keep delivery local and bounded. Rank direct obligations and conflicts first. Link to details if the brief is long and retain the complete machine-readable set for verification. Cache only per worktree and session, keyed by task, targets, revision, relevant file contents and policy digest. Rebuild on stale inputs. Exclude secrets, private data, raw prompts, provider replies and traces. Parse candidate code as data without executing it. Unknown scope must surface the gap and retain the broad verification fallback.

### What still needs prose

| Source | Keep available | Move into repository automation |
|---|---|---|
| [AGENTS.md](../AGENTS.md) and [CLAUDE.md](../CLAUDE.md) | Short entry point, product purpose, grade level, teaching intent, architecture and authority boundaries. Retain the Non-negotiables heading consumed by review tooling. | Path routing, required check selection, preflight, evidence rules and current guard lookup. |
| [verify-tutor](../.claude/skills/verify-tutor/SKILL.md) and feature guides | Unusual reproduction steps, interaction details and troubleshooting that help explain a failure. Surface just the matching sections. | Fake server setup, isolation, cleanup, case selection, viewport requirements and evidence validation. |
| Domain specs and vendor references | The reason for an exception, behavior that supersedes an earlier rule, and relevant external protocol semantics. Link directly to the applicable decision. | Enforce invariants in types, state transitions, static checks and tests. Show the relevant positive and negative cases automatically. |

Keep related source and tests available for inspection. The 87-row planning matrix, historical reports and all unrelated guides stay out of routine agent context. Remove a manual reading requirement only after the corresponding automatic delivery and independent verification controls pass.

### How to prove discovery is automatic

1. **Cold start.** Use a clean disposable checkout and a fresh client with no remembered context. Give a task with no filenames or testing hints. Capture a sanitized event sequence showing target resolution, the brief delivered in the agent's input and the subsequent write. Check each supported client and write mechanism. A successful resolver process alone is insufficient.
2. **All 87 sub-features.** Start from a representative production path or symbol for each reviewed ID, without passing the expected ID to the resolver. Compare against independent expected feature, rule, code and regression references. Add the reverse lookup from ID to source. Remove a binding, dependency or required control and require the missing ID to be reported. Include an unrelated feature as a precision control.
3. **Refresh and failure.** Exercise clean and dirty trees, patch batches, renames, deletions, scope expansion, stale cache, session resume, a conflicting old spec and an unmapped source. Verify relevant deltas arrive before subsequent writes. Simulate disabled delivery and verify the client claim remains UNPROVEN even if the full suite passes.
4. **CI parity.** Run deterministic resolver fixtures, adapter event replays and negative controls in the QA suite without client credentials or model calls. Compare normalized obligations for identical inputs locally and in CI. Keep actual client delivery evidence separate from simulated events. A client that misses the brief cannot suppress a required test.

## First three fixes

Use the following proposed check IDs across tests and CI. Each fix gets its own commit and pre-fix witness. The product work can use the existing native verifier while the shared adapter is being prepared.

### A · 下一题 → 读题目和选项 → 自动语音追问

**Observed.** On the built app with synthetic `sheet-7.png`, enable 自动模式, read question 1, wait for 我在听，你说吧。, tap 下一题 and then 读题目和选项 on question 2. The single socket closed, the mic track ended and listening never resumed during the observation window. [ReadAlong.go](../web/src/reading/ReadAlong.tsx) hands a live transition to `chat.say`. [ReadButton](../web/src/reading/ReadButton.tsx) stops active or connecting chat and drops the completion callback whenever it interrupted chat. [J11](../qa/e2e/journeys/j11-reading.spec.ts) currently protects that behavior for an ordinary same-question reread.

**Proposed rule.** Treat the first explicit full read after 下一题 as part of entering the new question. With auto on, finish reading the current question and options, then listen on that question exactly once. Preserve the ordinary same-question interruption rule outside that transition. This narrowly amends [T105 A1](../docs/SPEC-reading-worksheet-regressions.md) and R127. R147's single-item behavior stays intact.

- **`reading.next.listen`** · Give [auto-conversation](../web/src/reading/auto-conversation.ts) a one-use navigation intent bound to lesson, destination question and navigation generation. Consume it on the destination's first full Read. Invalidate it on another move, a real child turn, explicit stop, auto-off, photo change or unmount. A late completion from an earlier visit to the same question must do nothing.
- Keep one audio owner. Cancel the superseded narration and retire old mic tracks before page playback. Reuse [reader outcomes](../web/src/voice/reader.ts) and recheck current focus, auto setting, playback generation and [chat phase](../web/src/talk/useVoiceChat.ts) at natural completion. Start once if idle. Prevent duplicate starts and overlapping audio. Normal 下一题 without a second tap must still work. Option, meaning and hint playback never acquire this intent.
- **`J11 next-read-listen`** · Exercise both idle and already-live entry, including a connecting handoff and a tap after automatic narration finishes. Check the visible question, one active socket and mic, listening after playback, and a synthetic spoken answer acknowledged once for question 2. Verify no write to question 1. Exercise auto-off, explicit end, denial, playback failure, double tap and A→B→A in the bounded model. Keep the existing same-question J11 control. Reinstate unconditional callback suppression in a disposable copy and require this new case to fail.

### B · Show who saved the review

**Observed.** A manual 记为待复习题 returned `saved: true` and `mistake.status: review`. Two on-screen messages called it automatic. The button area first showed 已记入学习情况, then showed 已自动加入学习情况 after 上一步 → 下一题. [Remember](../web/src/reading/Remember.tsx) loses component-local state on remount. [ReadAlong](../web/src/reading/ReadAlong.tsx) and [FollowUp](../web/src/reading/FollowUp.tsx) also format their own messages.

- **`reading.receipt.source`** · Use the existing [server decision](../backend/src/memory/reading.ts) and [per-question receipt reducer](../web/src/reading/receipts.ts). Require a confirmed receipt for the requested lesson and question from [the review route](../backend/src/routes/reading.ts). `review` displays **已手动加入学习情况**. Automatic `help` or `wrong` displays **已自动加入学习情况**. `resolved` clears the provisional notice. Keep any count separate. `updated` describes a database operation and cannot determine who saved it.
- Use one formatter and one accessible announcement beside the controls. Remove contradictory automatic banners and duplicate success state. Preserve the practice action after a confirmed manual save, vocabulary behavior, first answer, repeat count and manual-review precedence. Do not turn a failed, expired, mismatched or receipt-less response into success. The route currently returns `saved: true` even if `recordTurn` returns null. Make that outcome explicit and retryable.
- **`J11 manual-review-receipt`** · Check fresh manual save, automatic save alone, automatic → manual, help → correct → manual, delayed voice events, navigation away and back, and failed save → retry. Compare exact text and absence of the opposite label, then query attempts and knowledge. One question in one session produces a single attempt and no extra failure increment or vocabulary write. Update existing J11 checks for the three old message locations in the same change, retaining failure and resolution coverage. Mutate the formatter to always return 自动. The manual case must fail and the automatic control must pass.

### C · Keep the original 几何体 diagram in 学习情况

**Observed.** The [reading save](../backend/src/memory/reading.ts) stores `q.sentence`. [Homework grouping](../shared/src/problems.ts), [attempt validation](../backend/src/routes/memory.ts), [storage](../backend/src/memory/attempts.ts), [history](../backend/src/memory/history.ts) and [dashboard rows](../web/src/dashboard/History.tsx) lack a diagram field. A synthetic POST with an extra `diagram` object succeeded. The subsequent GET returned a text-only history row. Two different sheet IDs with the same stem 数一数，有几个正方体？ and answers 2 and 4 saved two attempts but listed one. [Summary deduplication](../backend/src/memory/summary.ts) and reading repeat matching both rely on [text similarity](../backend/src/memory/question.ts). These probes isolate storage and identity. They did not test recognition of a real photograph.

**Target.** A parent can identify and enlarge the actual figure beside the correct question after reload. Preserve the spatial arrangement, labels and pictured choices. A description, guessed redraw or a generic cube icon cannot replace the original. Cover diagram-dependent questions beyond the exact skill name 几何体.

1. **`figure.extract` · Capture from the source.** Extend [reading](../backend/src/brain/reading.ts) and [grading](../backend/src/brain/parse.ts) contracts to distinguish text-only, diagram present and region uncertain. Request normalized regions in the existing photo call. Validate finite bounds, orientation, dimensions, item association and multiple figures against the exact [uploaded image](../web/src/photo.ts). Use browser canvas to crop the original pixels, including labels and relevant choices. Preview the crop and offer 调整配图 or 补充配图 if a region is wrong or missing. Never silently save a known visual question as complete when its figure is unavailable.
2. **`figure.attach` · Bind before saving.** Stage a bounded local crop under a server-issued reference scoped to the lesson or worksheet and the original item occurrence, including subparts. Validate image type, decoded size and ownership. Carry the binding through reordered focus, grouped steps, cached grading and edited readings. Resolve it server-side for [reading](../backend/src/routes/reading.ts), [Check](../web/src/pages/Check.tsx) and [voice homework](../backend/src/voice/tools/sheet.ts). Cover manual, typed and voice saves. Keep the binding outside the voice payload. [readingFor](../backend/src/routes/voice.ts) currently spreads the conversation object, so switch to an explicit allowlist and assert no image data, paths or private references reach the voice provider. A save racing an upload must remain visibly pending or retryable.
3. **`figure.history` · Persist and match.** Add an optional attempt-to-figure association via [SQLite migrations](../backend/src/store/migrations.ts). Commit the link with the attempt and preserve it on refresh. Use source identity plus item occurrence and verified figure identity for visual questions. Different figures with the same stem stay separate. Rechecking the same sheet or retrying one question must not duplicate it. Apply the same rule to reading, history, summary and repeat counts. Preserve text-only behavior. A missing figure must never borrow a nearby question's image.
4. **`figure.display` · Render and delete.** Return availability and an attempt-scoped image endpoint in [the history API](../web/src/api.ts). Show a legible thumbnail and accessible zoom in 答题记录 on desktop and phone. Serve only active, linked crops with private no-store responses. Keep them local and separate from [clearable traces](../backend/src/routes/trace.ts). Explain that retention boundary in the parent UI. On single or bulk [soft deletion](../backend/src/routes/attempt-management.ts) revoke access and remove unreferenced crops. Expire abandoned staging. Old attempts remain readable. For a known missing diagram show 配图缺失 · 请补充原图 and offer manual reattachment. Leave ordinary text-only records alone. Never infer old images from similar text or auto-migrate family data.
5. **`J11/J1/J4 → J9/J14 figure-history` · Verify end to end.** Generate two synthetic sheets with identical wording and different solid arrangements, plus a multi-question page, rotated page, clipped figure and text-only control. Use independent expected regions and distinctive landmarks. Drive upload → review or confirm → reload 学习情况 → zoom. Assert correct decoded content and association for both rows, including after restart, editing and filtering. Check 390px and desktop layouts. Clear synthetic traces, delete one row and verify surviving references and revoked access. A nonempty image URL alone earns no credit.

Add scripted extraction checks and deterministic crop comparisons to the offline suite. Register the new routes, case-specific steps and viewport evidence in the feature map. Use a temporary database reopened by the test harness for restart checks. Fuzz malformed regions, oversized payloads and cross-question references. Seed dropped, swapped and text-merged figures separately. Require the named failure for each. Link this to [F07](tutor-eval-casebook.md#first-parent-reports) while scoring visual retention independently from model grading and explanation quality. Synthetic replay cannot establish live localization accuracy.

## What the current code proves

[verify.yml](../.github/workflows/verify.yml) already runs [seven native steps](../qa/src/steps.ts) for PRs to main. The macOS job checks out the head SHA and runs checks, typecheck, workspace tests, four offline suites, mutation, build and Playwright. It rejects a stale, dirty, unsuccessful or skipped report. [Grade authentication and owner approval](../docs/qa/trust-loop.md) are separate jobs. Required-check settings and actual approval enforcement remain unverified.

| Existing protection | Reproduced gap | First failing test to add |
|---|---|---|
| [C5](../qa/src/checks/corrections.ts) checks citations. [Full verification](../qa/src/correction-proof.ts) matches exact Vitest names and [grading](../qa/src/grade-context.ts) recomputes membership. | Removing only R111's binding failed. Removing the row **and** binding yielded zero problems against the same test results. [S4](../qa/src/guard.ts) catches local row deletion when installed, but allows same-ID edits. | Compare against a reviewed base with hooks off. Delete both, then keep the ID and replace its only test with an unrelated passing test. Reject each by ID. |
| [evalGaps](../qa/src/proof-coverage.ts) checks mode, revision, cleanliness, zero spend, execution errors and replay identities against the supplied recording. | Removing one worksheet result failed. Removing the same entry from the recording and result passed. A new finding also passed. [Practice and worksheet findings are explicitly allowed](../qa/src/proof-coverage.test.ts). | Require independent scenario membership and a separate quality verdict. Drop one scenario in both inputs, then inject an answer leak into a complete run. |
| [The map](../qa/feature-map.yaml) lists 18 journeys, 36 test titles and 113 step labels. [caseGaps](../qa/src/proof-coverage.ts) matches titles and pools steps across each journey. | Assigning all 27 J11 labels to one of its 15 cases passed the pure matcher. [T105](../qa/evidence/T105.yaml) cites J11 video for P1, A1 and G4 and J16 video for W1. Video presence cannot identify the assertion. | Move a screenshot to a sibling, reuse a file or remove a required viewport. Fail on the exact case, step and viewport even when the totals match. |

The probes above exercised the named functions in memory. The worksheet probe used a synthetic clean header to isolate membership and quality. The original dirty reports were left intact. These are limits of individual validators, not evidence that a protected PR passed.

## Select acceptance and regression tests from the blast radius

**Proposed repository contract.** Every change gets two independently derived sets of checks. **Acceptance** proves the approved change, including each criterion in [acceptance.yaml](acceptance.yaml) and the new failure reproducer. **Regression** protects behavior reachable from the change, including older corrections, adjacent controls, persisted state and downstream screens. Require their union plus the existing [full baseline](../qa/src/steps.ts). A test can satisfy both sets when its named assertions prove both outcomes. Preserve each binding in the report.

### One selection policy for local work and CI

1. **Declare expectations in code.** Use the pinned adapter for capability paths, producer → consumer edges and risk classes. Keep stable sub-feature IDs on the executable assertions in native tests. Extend [feature-map.ts](../qa/src/feature-map.ts) to export the machine-readable bindings and compare them with the guide IDs. Keep [C6](../qa/src/checks/coverage.ts) for route inventory. Check method plus path for HTTP and event type for socket contracts. The [87-row table below](#acceptance-and-regression-coverage-for-all-87-sub-features) is a migration plan. CI must work without reading it.
2. **Derive impact.** Use both old and new paths for changes, deletions and moves since the merge base. Include staged, unstaged and new files in local worktree mode. Map source, shared types, prompts, fixtures, schema, configuration and test helpers to their producers. Traverse the union of reviewed and candidate edges transitively, once per capability. Cover imports and explicitly declared dependencies across HTTP, sockets, SQLite, caches, browser storage, generated files and print output. Check observed imports and routes against declarations. Unmapped code, missing edges or ambiguous impact select the full suite and leave the gap UNPROVEN until classified.
3. **Apply all relevant risks.** Direct edits inherit the shared boundary rules. In the inspected shared `obligations.mjs`, indirect consumers inherit explicit checks, behaviors and models, while automatic boundary classes apply only to direct edits. Declare required downstream assertions and classes explicitly, including valid and invalid examples where their contract is at risk. Use distinct behavior IDs per feature, class and scenario so a base definition cannot mask a new assertion. Test this with changes that touch only a producer.
4. **Plan locally, recompute in CI.** Expose the pinned `plan --worktree` result through the repo for quick iteration. List changed path → affected ID → reason → exact acceptance and regression cases → command. Run the selected cases locally before the full clean run. CI derives the committed plan independently from the trusted PR base and exact candidate, even with hooks disabled. For the same committed inputs, require identical normalized selections, seed and policy digest. Keep all seven native steps and every mapped browser journey in the PR job. Selection adds required proof and focused reruns. It cannot prune the full minimum.
5. **Enforce the result.** Extend [verify.ts](../qa/src/verify.ts), [proof-coverage.ts](../qa/src/proof-coverage.ts) and [grade preparation](../qa/src/grade-context.ts) to compare required, launched and completed assertion IDs. Bind task, criterion, sub-feature, case, evidence kind, fixture, seed, attempt, base and candidate SHA. Require one passing result per required variant in a complete run. Retain failed attempts. A failing assertion or surviving critical mutant is FAIL. Missing mappings, skipped tests, stale results, empty generators or insufficient bounds are UNPROVEN. Both block after activation. Print the missing ID and exact local rerun command.

**Example selection for fix A.** A change to `web/src/reading/ReadButton.tsx` selects the new `reading.next.listen` acceptance case. Follow the caller to ReadAlong and the handoff to voice. Keep the ordinary same-question interruption, single-item start, auto-off, failure and stale-callback regressions. Run the bounded navigation model and mutate the completion guard. A display-only edit to the button does not by itself change the socket decoder. Select decoder fuzzing when the affected contract includes frame processing. If impact cannot be narrowed reliably, keep the broader set.

**Separate permanent coverage from conditional runs.** On every PR check all feature declarations, all existing baseline cases and the exact mapping to runnable checks. Select additional deep cases for impacted contracts and always retain any deep checks already in the baseline. At initial migration and on policy changes, execute all declared layers to establish coverage. A focused result can claim only the affected subset. Never fill in a missing candidate result from a previous commit.

### Which extra tests a change selects

| Trigger in affected behavior | Required executable evidence |
|---|---|
| Every implementation change | Existing static checks, typecheck, unit tests and task acceptance. A correction also needs its failing-first regression and passing control. A changed check or fixture must exercise its own negative control. |
| User action, visible result or layout | Playwright on the built app. Observe the action, outcome, relevant viewport and independent side effect. For an API with no UI use an integration test. Keep the 12 currently undriven paths separately visible. |
| Values vary across valid inputs | Property-based testing (PBT). Generate boundary values, permutations and equivalent representations. State what must always hold using an independent oracle. Store seed, sample count and reduced failing input. |
| Untrusted JSON, media, route bodies or socket frames | Contract tests **plus** valid-input PBT **plus** bounded malformed-input fuzzing. Require controlled rejection or specified recovery, no unintended writes or calls, and a valid neighboring control. Store corpus hash, limits and reproducer. |
| History, retries, navigation, concurrency or timing | Model-based testing (MBT). Define state, allowed actions, transitions and observable effects independently. Compare after each event, include reordered completions and retain the shortest failing sequence. For concurrency also require mutation checks. |
| Critical grading, spending, identity, persistence, privacy or verification guard | Targeted mutation. First prove a clean control, then change one guard in an isolated copy. Only the designated assertion can kill it. Restore and rerun. Keep current Stryker thresholds and reading mutants. |
| Provider, prompt, tool, model output or score | Offline synthetic replay and deterministic eval with exact case membership and quality decisions. Also check the prompt or tool contract directly. Use approved live evidence separately for actual provider claims. |
| Database schema, durable data or stable output | Test upgrade from the prior schema, restart, read/write round trip and retained identities. For PDFs or serialized output compare normalized structure and content. Never rewrite expected data in CI. |

**Model families to extend.** Reuse [B15](../shared/src/phase2-properties.test.ts), the [2,401 reading sequences](../web/src/reading/auto-conversation.test.ts), [125 SQLite histories](../backend/src/memory/reading-model.test.ts) and [B18](../backend/src/voice/relay-model.test.ts). The following are proposed additional bounds. Share generators and models across features that use the same state.

| Model | Initial scope and invariant | Broken transition to detect |
|---|---|---|
| Reading navigation and audio | Two lessons, two questions, idle/connecting/live, auto on/off. Explore up to four events after reaching question 1 live, including Next, Read, end, stop, new photo and late completion. Exactly one owner and only the eligible current question may start listening. | Suppress the post-Next start or let an old completion start twice. |
| Receipts and attempts | Two questions, two sessions, help, correct, wrong, manual review, failure and delayed delivery. Explore up to four events plus the explicit longer sequences in B. Preserve source, first answer and one increment per genuine repeat. | Late help overwrites a manual receipt or a retry inserts twice. |
| Diagram lifecycle | Two equal stems with distinct figures. Exercise both upload completion orders and save, retry, reload, replace and delete. Check the durable binding after every operation and after reopen. | Merge by text, swap crops or serve a deleted crop. |
| Practice and parent actions | Two items or pages, up to two tries per item. Enumerate retry, help, change filter, return, submit and duplicate delivery around the relevant transition. Compare score, selection and stored IDs to an independent set or event history. | Count help as a try, credit a retry or lose an off-page selection. |
| Provider and permission changes | Two generations or requests with grant, refusal, revoke, success, timeout and late completion in both orders. Compare active generation, pending work and calls under the current setting. | A stale callback publishes or a disabled feature dispatches. |

### Acceptance tests for the selector itself

Run these as small deterministic QA fixtures with neutral task wording and hooks disabled. Assert the exact set for each fixture graph. The examples below give minimum downstream coverage in the real app. Additional affected consumers remain required.

| Only changed input | Acceptance and downstream regressions selected | Negative control |
|---|---|---|
| [ReadButton.tsx](../web/src/reading/ReadButton.tsx) | A, `j11-auto-mode`, `j11-audio-owner`, `j11-voice-question`, `j11-turn-actions`, audio model and callback mutations | Leave all direct button tests green and drop the post-Next browser assertion. |
| [reading-decision.ts](../backend/src/memory/reading-decision.ts) | B, `j11-first-answer`, `j11-english-fills`, `j9-dashboard`, receipt model, SQLite and persistence mutations | Remove one late-delivery control while preserving the same total. |
| [question.ts](../backend/src/memory/question.ts) or [migrations.ts](../backend/src/store/migrations.ts) | C, `j1-confirm`, `j4-save`, `j11-first-answer`, `j9-dashboard`, `j12-select`, `j14-bulk`, identity properties and restart tests. Include all other users of a changed table. | Delete the memory → history edge in the same diff. The base still selects history. |
| [parse.ts](../backend/src/brain/parse.ts) | Valid/invalid contract, separate PBT and fuzz runs, parser mutation, grading replay and downstream checks including `j1-read`, `j4-sheet`, `j8-compare`, `j13-matching` and history | Supply property results as fuzz evidence or remove an expected replay while editing its recording. |
| [verify.ts](../shared/src/verify.ts) | Independent arithmetic oracle, calculator mutants, confirmation and recheck in J1/J2/J4, practice scoring, history and J13 expressions | Keep the overall score unchanged by swapping two item verdicts. |
| [grade-context.ts](../qa/src/grade-context.ts), workflow, adapter, global test helper or inventory | Full coverage and verifier self-tests. Recompute against trusted base policy. Changes to shared runners and policy inputs require owner review. | Remove a guard, its test, its guide ID and its result together. Also try a rename, unknown path, cycle, missing runner and stale receipt. |

## 1. Enforce corrections directly in code

**Source of truth.** Put each guard in the application boundary, checked type or static rule that prevents the defect. Put its executable counterexample beside the owning code. Keep stable IDs on those definitions. Remove both `docs/qa/corrections.md` and `qa/correction-cases.json` after migration. Do not recreate the narrative in JSON, TypeScript comments or another checklist.

### What CI compares

- Declare the correction ID and a stable case key on each relevant static check, Vitest case, eval assertion, Playwright case or targeted mutation. Use literal metadata on executable declarations. Keep full test names, parameterized member keys and expected good controls. A shared assertion may guard multiple IDs. A comment, string occurrence, pending task or passing sibling cannot satisfy a guard.
- Replace [C5's table parser](../qa/src/checks/corrections.ts) with a syntax-aware check using the installed parser. Extract declarations from the reviewed Git base and candidate independently without importing candidate code. Reject duplicate keys, empty member sets, missing test bodies, unrecognized declarations, removed guards and downgraded evidence. Keep C7 skip and focus detection effective for every supported declaration form.
- Compare identity and membership, including each parameterized case. Adding a passing test cannot offset deleting R111's only failing example. A rename or supersession requires a reviewed old-to-new mapping and the original failing control. Test R147's narrow change to R127 separately from fix A. Keep manual cancellation effective outside the new navigation transition.
- Run the guards. [verify.ts](../qa/src/verify.ts) currently infers every registered static check from one successful process. Record individual executions and scope, including [C9](../qa/src/checks/run.ts). Match each declared assertion exactly once to a passing native result. Emit per-ID outcomes in ignored run artifacts and recompute them from raw results during grading. Missing, duplicate, stale, skipped and wrong-run results block the affected claim.
- For every new fix, retain the pre-fix revision, synthetic reproducer, expected assertion failure, passing revision and adjacent control. Reject setup failures as evidence. For fragile existing guards, remove the protection in a disposable copy and require the designated assertion to fail. Keep missing historical evidence explicit. Test names and hashes alone cannot detect a weakened assertion.

### Remove the old readers together

1. **Prove parity once.** Read the two legacy inputs from the reviewed base. Compare all 155 IDs, 307 test groups and 373 memberships covering 359 distinct file/title pairs. R1, R17, R19 and R20 use static checks only. R2 combines C3 and a test. Check exact associations as well as counts. Run the migration tool once against both formats, then remove the old reader from the normal path.
2. **Switch the consumers.** Update [C8](../qa/src/checks/comments.ts) to validate cited IDs against real guards. Change [S4](../qa/src/guard.ts) to compare staged guard definitions. Preserve unrelated baseline and exception protections. Update [verification](../qa/src/correction-proof.ts), [grade preparation](../qa/src/grade-context.ts), [policy hashing](../qa/src/acceptance.ts) and [review context](../qa/src/review-codex-cli.ts) to use the committed guard definitions and execution results. Keep the Non-negotiables section. Update active instructions, fixtures and tests that demand Markdown rows. Leave signed historical verdicts untouched.
3. **Support the shared runner.** At shared revision `c26d585`, `results.mjs` extracts IDs from Markdown table rows and `bootstrap.mjs` searches Markdown paths. Add a code-guard input to shared discovery and `correction.proof`, verify it on a disposable repository and pin the reviewed version. Read the independent source inventory at each revision. A runner-generated results list cannot define what was expected. Run bootstrap dry-run and doctor after cutover. They must recognize Tutor without proposing a new ledger.
4. **Cut over without weakening CI.** Require parity, updated consumers and owner review for the S4-protected deletion. Verify from a clean checkout with hooks off and both files absent. Remove the R111 guard and its test together. The base comparison must still name R111. Restore them and remove the assertion while retaining its title. The targeted mutation must survive and fail CI.

**First group for stronger coverage.** Of the legacy IDs, 22 mention evals and 10 mention journeys, with R134 and R135 in both groups. None of those 30 directly binds a replay or browser result. Add the missing executable checks and report uncovered IDs during migration. Keep existing Vitest coverage.

| Correction | Additional proof to require | Negative control |
|---|---|---|
| R61 | [J11](../qa/e2e/journeys/j11-reading.spec.ts) first case, `1 photo`, knowledge box visible before the first question | Skip the box and go straight to the first question |
| R88 | Scripted reading, `s18-printed-practice-6q`, worksheet group, both boxes and all six ordered questions | Truncate to two questions while preserving the two boxes |
| R94 | Worksheet replay, `english-custom-diverse-8`, plus J16 English preview and PDF | Insert Chinese only in the rendered PDF |
| R111 | Fresh-start control, reducer search and separate adapter and reducer mutations | Let a retired frame cancel the eight-second deadline |
| R113 and R114 | Per-fixture incident replay identity, digest and expected effects | Remove one registered fixture or replace its expected effects |

Link J18 to visible recovery under R71. A green J18 cannot prove that a cancelled audio buffer stayed off the socket.

**Review boundary.** Protect guard declarations, test assertions, expected inputs, thresholds and the verifier. Keep owner review for policy changes even in the pilot. A PR cannot authorize its own exception. Require the exact old and replacement IDs, reason and reviewed decision. A comment or local bypass flag supplies no hosted authorization.

## 2. Make offline evals decide regressions

Extend [offline.ts](../qa/src/offline.ts) and [proof-coverage.ts](../qa/src/proof-coverage.ts). Keep the four existing invocations. Save raw results before judging them, including on failure. Run the same pure quality checks again in grade preparation. Report execution and quality separately for every suite.

| Suite and current observation | Proposed PR requirement after review | Negative control |
|---|---|---|
| **Synthetic grading** · 90 runs, 45 per model. Both scored 196/198 blanks. Manual [comparison](../qa/src/evals/baseline.ts) passed. The offline step does not call it. | Recompute metrics from runs and truth. Require the exact model, effort, case and repeat inventory and both reviewed baselines. Call `compareRun` with [GATES](../qa/src/evals/gates.ts). Keep the 3-point accuracy allowance, zero cut-off guesses and no rise in silent misreads, silent wrong marks or failed calls. Confirmation-rate warnings stay warnings. Replay gets no live noise allowance. | Introduce one silent wrong mark with unchanged extraction accuracy. Drop one repeat or remove a baseline. Each must fail for its own reason. |
| **Scripted reading** · five clean groups. [readingJobs](../qa/src/evals/reading-jobs.ts) now covers s16–s22. The [guide](../.claude/skills/verify-tutor/reading-eval.md) describes only part of this inventory. | Keep exactly `reading`, `talk`, `math`, `worksheet`, `explanation`. Emit executed IDs for each fixture, turn and assertion against an independent expected set. Require full s16 story/options, s17 translation and distinct hints, s18 two boxes/six questions and concise explanation, s19 fills/navigation, s20 repairs, s21 passages 19/20 and s22 contextual answers. | Return five empty failure arrays while skipping s22. Duplicate an advance, omit Q6 or merge both passages. Reject each. |
| **Practice and explanation** · the pinned 27 entries yielded 0/3 clean sets and 16/24 clean explanations. Findings were diversity ×3, sentences ×5, long-sentence ×2 and make-ten ×2. | Require the pinned input, exact kind/ID/model/effort and complete output. Propose zero calculator, unchecked-math and hint-answer failures. For existing findings compare per-case multisets of check, affected item and occurrence against a separately reviewed allowance. Block new or worsened findings and retire resolved allowances on review. Keep current debt visible until approved. | Move a finding to a clean case while fixing another. Duplicate one long sentence. A flat total must never hide either change. Reject zero jobs and substitution of the 66-entry analysis recording. |
| **Worksheets** · five clean scenarios. [replaySheets](../qa/src/evals/worksheet-jobs.ts) iterates the recording. | Require one reviewed model/effort result for every [SHEET_CASES](../qa/src/evals/worksheet-cases.ts) ID in both recording and output. Protect those IDs against base shrinkage. Require zero [deterministic findings](../qa/src/evals/worksheet-checks.ts) on this set. Check count, selected topics, levels, English-only and format constraints, repeated stems, intro and hint leaks. | Replace `challenge-7` with a second clean scenario, omit a selected topic, leak one answer or repeat a stem with different numbers. |

Protect recording and truth digests as well as case names. Validate nonempty input and output, exactly one result per expected key, no extras, no errors and the declared mode. Add a stable item identifier to [finding records](../qa/src/evals/practice-report.ts) where only free-text detail exists. Never derive a new allowance from the candidate being judged. Keep detector tests with paired good and bad examples so deleting a scorer cannot masquerade as an improvement.

[Practice replay](../qa/src/evals/practice-jobs.ts) checks the last recorded text. It cannot exercise today's generation retries. Add scripted provider tests of `makePractice` for valid-first, repair-then-valid and twice-invalid batches, distinguishing worksheet-quality retries from parsing retries. [Worksheet replay](../qa/src/evals/worksheet-jobs.ts) already drives the app generation path. Neither suite measures today's provider. Keep private sets, judge scores, live audio and uncalibrated teaching-quality claims outside PR verdicts.

## 3. Bind fragile outcomes to browser cases

Use the [feature index](../.claude/skills/verify-tutor/features/README.md) and existing Playwright specs. Extend [the exporter](../qa/src/feature-map.ts) to associate each literal case with its own steps and required viewport variants. Reject ambiguous helper expansion. Keep stable case IDs across title edits. Protect the reviewed map against simultaneous deletion of a test and its generated entry. Require real user actions, clean console, expected UI and an independent read of persisted effects when applicable.

[Journey parsing](../qa/src/journeys.ts) currently keeps numbered PNG attachments, video, trace and final screenshot. Extend it to preserve case-specific PDFs and structured assertions. Check nonempty files within the same run, prevent attachment reuse and bind them to the grade digest. Keep failed attempts. Update [task evidence matching](../qa/src/evidence.ts) to resolve case and step together. Migrate broad video references only after equivalent proof exists.

| Priority and source | Retain or add to the existing PR journeys | Defect that must turn CI red |
|---|---|---|
| **First · R146–R150, R152–R155** · [T105 P1/A1/G1–G4](../docs/SPEC-reading-worksheet-regressions.md), [J11](../qa/e2e/journeys/j11-reading.spec.ts) | Attach named steps for both passage orders, one natural mic start after reload, denial/retry and saved off. Pair the existing typed s22 sequence with injected speech through the real reading tool. Check one acknowledgment, first answer, receipt, wrong rows and fail count after reload. Keep controls for negation, competing guesses, incomplete lists and navigation. | Start twice, grade “Yes” after a next invitation, retain a false miss after help then success, or erase a genuine prior miss or manual review. |
| **First · R71, R100–R104, R111, R113–R114, R141** · [J4](../qa/e2e/journeys/j4-talk-homework.spec.ts), [J18](../qa/e2e/journeys/j18-talk-stall.spec.ts) | Retain the silence warning, same-photo reconnect, successful answer and five distinct saved questions. Add a fake-provider late-frame case with observable playback starts. Cover failed reconnect and muted recovery separately. | Old audio suppresses a warning, plays twice or crosses photos. A reconnect duplicates history. |
| **First · R42, R54, R94, R106, R151, R154** · [J12](../qa/e2e/journeys/j12-selected.spec.ts), [J16](../qa/e2e/journeys/j16-notebook.spec.ts) | Bind W1 to `2 english-worksheet-print` and `english-diverse.pdf`. Keep selected safe words in the first Key Points section through regeneration and PDF extraction. Test summary-off, requested formats and repeated stems separately. | A heading alone, a safe word only under Study Tips, a leaked answer or a missing selected topic must fail. |
| **Next · R4–R7, R30, R36, R64, R91–R93, R98–R99** · J1–J3, J4, J11, J13, J15 | Confirm uncertain readings before wrong marks. Cross-check calculator truth, saved first answer, one miss on retry, a later repeat increment and no knowledge write. Add non-math `/api/regrade` to J2 using two same-number items. | Swap corrected answers, let a model override arithmetic, save twice or file a mistake as vocabulary. |
| **Next · R18, R39, R55, R92** · J7, J9, J17 and [undriven routes](../.claude/skills/verify-tutor/features/README.md#not-driven-yet) | Prove a disabled video setting prevents another provider request. Add scripted pending → complete polling and explicit disconnect warnings. Exercise trace detail using synthetic records, including an unavailable record with cost retained. | A disabled feature spends, the wrong record opens, or a failure appears successful. Keep routes marked undriven until assertions run. |

After fixes A–C, take F03 from [the earlier parent reports](tutor-eval-casebook.md#first-parent-reports). Reproduce keyed `s o _ p` → “you” → “yes” in a component test and injected J11 speech. Require one resolved U, denial reopening the blank and unchanged pronoun use in “How are ____?”. Keep this as a proposed repair with a known failing example until fixed. F02/F04–F06 need grounded phrase and navigation controls. F01 and F08 need evidence about the actual record or retrieval path. Fix C covers F07 history retention. Diagram-based grading remains a separate claim. No private capture is required for synthetic CI.

## 4. Replace the remaining mechanical instructions

| Source reviewed | Put the rule here | Keep in prose |
|---|---|---|
| [CLAUDE.md](../CLAUDE.md), [QA spec](../docs/SPEC-qa.md) and [task evidence](../qa/src/evidence.ts) | Expand the narrow eval path list and `CONFIRM_BELOW` trigger to cover reading, worksheet, persona, tool prompts and external templates. Test a neutral edit, deletion and rename. Require the applicable suite and prompt contract by ID. Verify calculator precedence in both directions and confirmation before a wrong mark. | Why the tutor speaks this way, the original character and who can approve spend. Preserve the Non-negotiables heading consumed by review tooling. |
| [Verification skill](../.claude/skills/verify-tutor/SKILL.md), [reading guide](../.claude/skills/verify-tutor/reading-eval.md), [T105 decisions](../docs/SPEC-reading-worksheet-regressions.md) | Encode precedence in state tests. Fresh single-item Read can start listening. Fix A permits the first full Read after 下一题 to resume listening. An unrelated live-chat interruption, failed playback or stale completion cannot. Help followed by first success clears the provisional receipt. A real miss or manual review persists. Test translation-first for English math separately from English lessons. | How to launch, inspect and clean up. Replace ambiguous blanket help and language instructions with links to the tested decisions. |
| [Reading checks](../qa/src/evals/reading-checks.ts), [explanation scorer](../qa/src/evals/explain.ts) and R139/R143 | Keep interactive teaching turns at two sentences or fewer with a question. Completed intermediate turns invite the next item. Final completion ends without another question. Score the separate written explanation format using its own 3–6 sentence rule. Test each closing against the other two. | Whether a child understands the wording, pronunciation and pacing. |
| [Feature recipes](../.claude/skills/verify-tutor/features/README.md), [QA playbook](../docs/qa/playbook.md) and [verification notes](../docs/qa/verification.md) | Retain C6 and the export check. Require an asserted case for every promoted route and a scoped reason for each undriven route. Fail a driven → undriven downgrade without review. Make console and page errors fail through a common Playwright fixture, including cases that omit a manual check. | User instructions and limits of browser emulation. Route mentions alone establish inventory. |
| [Trust-loop spec](../docs/SPEC-agent-trust-loop.md), [publication guide](../docs/qa/trust-loop.md) and [acceptance registry](acceptance.yaml) | Compare accepted criterion IDs **and kinds**, required steps, mutation targets, incident inventory, exemptions and retained-export list to the reviewed base. Test a removed criterion and a weakened policy with hooks disabled. Extend [policy hashing](../qa/src/acceptance.ts) to the adapter, pin and newly authoritative inputs. | Human authorization, independent assessment and incident context. Never turn a release note or past sign-off into ongoing permission. |

Expose command, scenario and evidence lookups through the verifier. Keep run outputs ignored. Keep [the existing skill link](../.agents/skills/verify-tutor/SKILL.md) and C8 references working. Remove duplicate procedural prose only after each replacement catches a seeded violation. Use Git history for retired prose.

## Apply the shared rules to Tutor

The shared checkout rechecked at `76db6cc` has `trust-loop.mjs` v1.0.0, adapter-v1 and distinct property and fuzz classes. The standalone prompt router still returns only unit and static for neutral parser, calculator, practice and relay edits. Tutor has **no adapter**. Its native checks work independently. Use the [reviewed portable pin](plan-global-verification.md#portability-check-before-project-work) and [adapter contract](plan-project-onboarding.md#3-connect-the-native-runner) for integration. Avoid creating a second selector or requiring a personal home directory on CI.

| Shared rule | Tutor binding and required control |
|---|---|
| `correction.proof` | Derive required corrections from code changes and compare with adapter inputs. Omitting an adapter entry must fail the before/after check. Verify the pinned runner on a checkout without a Markdown ledger. |
| `boundary.validity` | [Relay events](../backend/src/voice/relay-state.ts) require a generation on output. Add a compile-negative example and valid current/retired controls. For [provider JSON](../backend/src/brain/parse.ts) require a contract plus distinct valid generation and malformed-input tests. |
| `impact.coverage` | Map provider callback → relay → socket → recovery, calculator → grading → saved attempt and worksheet → preview → PDF. Include both base and candidate edges. Test removed edges, renamed inputs and an unknown executable boundary. Keep policy Markdown in the native diff review even when shared classification exempts prose. |
| `behavior.proof` | Use named assertions and actual effects. A critical mutation needs its designated failing assertion. [The reading mutant harness](../qa/reading-mutants.mjs) currently accepts any failing test in a selected suite. Tighten that before copying the pattern. |
| `model.scope` | Publish events, symbols, bounds, visited count, independent invariant, assumptions and shortest broken trace for B18 and the [SQLite model](../backend/src/memory/reading-model.test.ts). Keep the 125 three-event histories. |
| `model.freshness` | Add an unmodeled callback in a disposable copy. The prior green search must remain unproven until reviewed events and file digests cover it. |

### Walk one correction through Tutor

For R111, drive [startRelay](../backend/src/voice/relay.ts) with fake time. Run `turn → cancel → turn → output → timeout`. The [adapter tests](../backend/src/voice/relay-lifecycle.test.ts) require silence for the late frame and `response_timeout` at eight seconds. With `audioStarted → output`, fresh audio must reach the socket and settle the deadline. Replay [the incident](../qa/fixtures/voice-incidents/voice-cancelled-reply-4baac12ebd34.json) twice through [the incident path](../backend/src/voice/incident-path.test.ts), compare normalized effects and reject missing or corrupt fixtures. Never retain raw audio, identifiers or child transcripts.

### Voice model scope

[B18](../backend/src/voice/relay-model.test.ts) covers 137,257 prefixes through depth six. Its seven-event alphabet excludes `cancel` and `audioStarted`. A separate test samples 0, 1 and 3 retired frames with and without a fresh marker. Add 341 suffixes of length 0–4 over output, start marker, timeout and close after `turn → cancel → turn`. Independently track one outstanding warning until fresh audio, first timeout or close. Check no duplicate warning or post-close effects. A marker is assumed fresh. Provider provenance remains unproven.

Remove the adapter guard and reducer guard separately in disposable copies. Require each layer's own assertion to fail, then restore and rerun. The adapter can mask a broken reducer. Retain J18 as the visible recovery check. Escalate to a separate formal model only for a remaining ordering question after reversed photo-open and tool completions have been tested.

### Where fast-check and Bombadil fit

Use Vitest and existing Playwright first. Preserve [B15's seeded properties](../docs/qa/phase2-properties.md). For the parser exercise 0/1/29/30/31 items, 9/10/11 options and 7/8/9 accepted answers with ordered prefixes. Separately fuzz truncated strings, invalid envelopes and wrong field types with fixed bounds. Check tolerated wrappers against the actual parser. Removing either property or fuzz evidence must block that claim.

Optional pilots require dependency approval. Use fast-check if shrinking justifies it. For Bombadil, start J3 with six synthetic items on an isolated fake server. Explore wrong answer, retry, hint and tab return. Retain a reproducer for score inflation or duplicate saves and convert it to deterministic Playwright coverage. Random exploration supplies no PR pass.

## Delivery and CI acceptance

Register approved criteria and evidence kinds before implementation. Capture the current discovery gap for A–C and use those cases to develop the resolver alongside the fixes. Run each fix through failing example → repair → passing control → targeted mutation → browser regression. Use native verification for A–C while shared tooling is being prepared. Keep the old checks running during migration. Compare the candidate against the legacy obligations in the reviewed base until the one-time cutover. Retire the old readers only after the shared runner accepts code guards. Protect every new case from its first reviewed revision.

| Order | Change | Binary acceptance question |
|---|---|---|
| 0a | Repository context resolver and clean-tree discovery fixtures for A–C | Does each intended target produce its applicable rules and neighboring controls before a diff exists? |
| 0b | Automatic client delivery and scope refresh | Does a fresh session receive the applicable brief before its first write without a manual lookup? |
| A | Reading handoff in J11 | Does 下一题 → 读题目和选项 resume listening once on the new question when auto mode is on? |
| B | Manual and automatic review receipts in J11 | Does a confirmed manual save still say 已手动加入学习情况 after returning to the question? |
| C | Visual question capture, persistence, identity and dashboard | Do both same-text questions retain their own original figures after a restart? |
| 1 | Code guards and base comparison, followed by retirement of both legacy files | Does deleting R111 and its test fail in a checkout with no Markdown ledger? |
| 2 | Eval inventory, grading comparison and per-case quality decisions | Does one new defect fail its named case despite unchanged totals and complete execution? |
| 3a | Bind visible assertions, API effects, viewport steps and PDFs, starting with J11/J16/J18 | Does moving a step or losing a PDF fail the exact criterion while the intact run passes? |
| 3b | Complete code bindings for J1–J18 and enforce exact sub-feature membership | Does every one of the 87 reviewed IDs have individually executed proof for all required scenarios and layers? |
| 3c | Exercise the verifier by removing one binding and one result per ID in separate fixtures | Does each of the 174 probes identify the correct missing obligation? |
| 3d | Test discovery from production paths for every reviewed sub-feature | Can all 87 IDs be discovered from their owning code without supplying expected IDs or loading this plan? |
| 4a | Local and CI selection from the same base plus impact graph | Do equivalent committed inputs select identical acceptance and regression IDs with hooks disabled? |
| 4b | Targeted mutants and conditional deep checks | Does omitting any required property, fuzz, model, mutation or replay result invalidate the affected claim? |
| 5 | Clean PR rehearsal and separately approved activation | Does the trusted workflow reject a missing result, stale grade and unapproved policy change for the intended reason? |

**Rollout order.** Pilot context delivery and the feature binding validator with A–C. Extend to J11/J16/J18 and all other journeys. Report discovery, delivery and execution separately. Require all 87 IDs and every additional ID to pass before claiming full coverage. The minimum grows with the reviewed map. Keep the previous minimum on rollback and report uncovered additions.

**Every PR.** Keep `npm run verify` and all current suites in `verify-tutor`. Supply the reviewed PR base SHA to this job as well as the grade job. Compare base and candidate inventories before accepting results. Use the same validators locally and in grading. Keep Node 24, installed Chrome, Poppler, ffmpeg, temporary SQLite, fake providers and no live credentials. Preserve hosted manifest checks and local byte regeneration. Print only sanitized missing IDs, observed outcomes and rerun commands in CI. Keep screenshots, PDFs and traces local to the run.

**Prove the verifier.** Put small deletion, substitution, stale-artifact and bad-score fixtures in the normal QA tests. Add representative disposable patches to [verify:selftest](../qa/src/selftest.ts) for guard deletion, the scorer and the browser matcher. Run the expensive self-test after a clean passing full run for gate changes and in an authorized scheduled job. Measure the existing 30-minute PR budget before adding more browser permutations. Never skip the protected cases to fit it.

**Shared integration.** Pilot in a disposable checkout with a reviewed adapter on the base. The CLI requires both sides. Keep the pilot separate until the base and candidate can both supply the adapter. Bind named npm commands to native results in `trust-loop/check-v1` format with task, SHA, run, stage, class and assertion IDs. Avoid rerunning the entire verifier for each class. Reject stale artifacts, missing process attempts and empty output. Once the adapter exists, run the pinned CLI's `run` then `verify` against the same base, task, run ID and output directory. Both must exit zero. Preserve prior failures and follow the printed repair command for FAIL or UNPROVEN.

**Review and rollback.** Require a trusted workflow or equivalent external protection against a PR rewriting its own checks. Follow [independent grading](../docs/qa/independent-grade.md) and [policy review](../qa/src/grade-files.ts), including genuine owner evidence before a grade request. `npm run gate -- "$TASK" --request` emits an unproven request and exits 1. A fresh reviewer signs outside the checkout. Verify with `npm run gate -- "$TASK" --grade "$GRADE_FILE"`. Revert a faulty policy to the last reviewed version, retain failures and show lost coverage as unproven. No automatic baseline refresh, merge or deployment.

## Review evidence and reruns

Local diagnostics on Node 24.19.0 with untracked planning drafts. No committed implementation or independent grade is claimed.

- **Discovery baseline** · At Tutor `e89348e`, synthetic Edit events sent to [the existing hook](../qa/hooks/claude-pretool.sh) for ReadButton and question matching returned empty output. The protected environment-file path returned a G7 denial. No files were edited by the probe. The package has no context command and Tutor has no shared adapter. This demonstrates the current delivery gap. The proposed client integrations and 87 production-path probes remain unverified.
- **Quick** · C1–C9 clean across 549 files. Workspace Vitest JSON recorded 2,149 passing tests. The current correction matcher resolved all 373 memberships. Bootstrap dry-run proposed zero files and doctor reported zero issues. No `FACTS.md` was present. Shared `plan --repo . --base HEAD --worktree` exited 2 for missing base and candidate adapters.
- **Coverage plan review** · All 87 unique IDs match the generated feature inventory across 18 specs. The 12 undriven route paths remain separately tracked. Rechecked 18 QA tests and 11 property/model tests. In memory at shared `76db6cc`, a synthetic producer linked to all 18 journeys retained each of the 87 base requirements when its candidate binding and edges were removed. Withholding each corresponding synthetic browser result identified that ID as UNPROVEN. An indirectly affected untrusted boundary selected integration, property and fuzz only after explicit downstream checks were declared. These probes used synthetic results. Tutor still lacks the adapter, per-assertion execution records and the native 174 deletion checks.
- **New issue probes** · Built Chrome app at 820×1180 with scripted providers, injected mic and temporary SQLite. See `output/playwright/tutor-plan-7aKjjt/` for first, next, reread, saved, revisit and history screenshots. No console errors. The existing 13 focused web tests and 60 backend tests passed despite these gaps. The separate API probe saved two synthetic geometry attempts and listed one. These are pre-fix observations.
- **Browser diagnostics** · 36/36 passed with 113 mapped steps, zero skipped or flaky. Ten of 15 J11 cases had zero numbered step attachments, including all three focused T105 flows. Reassigning every J11 step to the contextual-answer case still produced no gaps. The shell wrapper failed after Playwright finished on a reserved zsh variable. The saved JSON and runner log independently confirmed the results. Local artifacts are in `output/playwright/verification-map-T5SDup/` and `output/playwright/verification-review-FzPlbc/`.
- **Replay** · All four commands below ran for ¥0. See section 2 for findings. Ignored reports are under `qa/runs/20261221-080140-e89348e-eval-reading-scripted/` and `qa/runs/20261221-080141-e89348e-eval-*/`. Dirty runs cannot support closure.
- **Full** · Excluded for this draft. **Deep** · Existing models ran inside Vitest. Mutation and verifier self-tests were excluded. **Live** · Excluded. **Hosted** · Workflow inspected only. **Release** · Excluded. For implementation, quick is optional, full, deep and replay are required, and live, hosted activation and release each need separate authority.

Run from the Tutor root. Use the grading directory printed by the first replay for `GRADING_RUN`.

```sh
npm run verify:checks
npm test -w qa -- checks/ledger proof-coverage correction-proof grade-context feature-map steps
npm test -w web -- auto-conversation receipts reader
npm test -w backend -- reading-actions reading-model history summary memory.test
npm test -w backend -- relay-model relay-lifecycle incident-trace incident-path reading-model
npm run eval -- grading --set synthetic --mode replay
npm run eval:compare -- "$GRADING_RUN/eval.json"
npm run eval -- practice --mode replay --from qa/evals/practice/live-20261212-07c7159-deepseek-low.replies.json
npm run eval -- reading --mode scripted
npm run eval -- worksheets --mode replay
npm run verify:e2e -- --grep 'J(1|4|9|11|14|16|18) '
npm run verify:e2e
```

After approved implementation, run `npm test`, `npm run typecheck` and applicable mutation checks before committing. Regenerate the feature map when its inputs change. Run `npm run verify` on the clean commit, inspect `qa/runs/<run>/`, then run `npm run verify:done -- "$TASK"` and obtain the required review. A focused run never closes a task.

## Acceptance and regression coverage for all 87 sub-features

**Target for implementation.** All 87 IDs in the reviewed [feature map](../qa/feature-map.yaml) need code-level acceptance and regression checks. The 36 passing Playwright cases establish journey coverage. Today the exporter lists sub-features separately and the result matcher ignores them. The number of individually proven sub-features is **UNPROVEN**. The following matrix specifies the expected contracts. It does not certify their execution.

**Read each row as a test assignment.** The ID prefix identifies the owning Playwright spec in [qa/e2e/journeys](../qa/e2e/journeys/). Numbered steps are starting points in the existing spec. A **new** entry needs a distinct assertion or scenario. Require a named browser assertion for each user-visible outcome and a separate check for the internal effect. Use one case for multiple IDs only when it reports each assertion independently. Add stable scenario keys for every branch, including the three fixes. A screenshot, title or ID tag alone never passes.

**Additional checks** use `I` for integration or contract, `P` for generated properties, `M` for a bounded state model, `F` for malformed-input fuzzing, `K` for a targeted mutation kill and `E` for a scripted eval or replay. The extra classes apply to changes affecting that aspect of the contract. For example, frame fuzzing belongs to the socket boundary and receipt-order models belong to delivery semantics. Apply the [blast-radius rules](#select-acceptance-and-regression-tests-from-the-blast-radius) on top. Keep expensive input permutations in Vitest and drive representative paths in Chrome.

**CI acceptance.** Compare the union of reviewed and new feature IDs to executable bindings, then compare each required scenario to the raw run. Reject missing, duplicate, orphaned or downgraded bindings. For all 87 IDs individually, delete one required binding in memory and then remove its passing result in a separate probe. Each probe must identify the affected ID. Repeat with a sibling substituted and a new undocumented feature. Retain the unchanged passing control. A newly added ID increases the minimum automatically. Report sub-features with all evidence, gaps by layer, and the separate undriven route inventory.

### J1–J3 · Homework and practice

| Sub-feature | Browser step and extra checks | Acceptance invariant | Regression to catch |
|---|---|---|---|
| `j1-pick` | 2 · I P F | Both photo inputs preview the chosen image and enable checking only after decoding. | A corrupt replacement submits the previous photo. |
| `j1-read` | 3 · I P F E | Every extracted item has its own reading. Only uncertain items are highlighted at the confidence boundary. | Shift a low-confidence mark to a sibling. |
| `j1-confirm` | 4, 6–7 · I P M K E | No premature writes. Confirmed marks, calculator tags, score and reloaded attempts agree, including figure identity in C. | Save before confirmation or trust a contrary model verdict. |
| `j1-explain` | 5 · I M E K | One tap speaks the current wrong item's first hint and waits. | Reveal the answer or invoke explanation twice. |
| `j2-edit` | 2 · P M | Editing any reading changes only the chosen occurrence. | Overwrite a same-number sibling. |
| `j2-recheck` | 3 + new non-math case · I P F K E | Arithmetic recomputes locally. Non-math edits reach regrade and map back to the correct item. | Reverse the reply order and apply marks by position. |
| `j2-drop` | 3 · M K | Changing an answer invalidates its prior explanation while other misses retain theirs. | A late old reply restores the wrong hint. |
| `j2-save` | 3 · I M K | Reloaded history contains the confirmed correction once. | Persist the original OCR reading instead. |
| `j3-from-sheet` | 1–2 · I P E | The request and displayed count match the latest confirmed mistakes. | Include an older sheet or a correct item. |
| `j3-ladder` | 2–4 · P E | Six questions and dots agree with the nondecreasing 1–6 difficulty sequence. | Insert a descending level in the middle. |
| `j3-hint` | 3–4 + new second miss · I M K E | First miss saves once immediately, gives a hint and leaves knowledge unchanged. Second miss reveals the answer. | Leak the answer early or save retry twice. |
| `j3-score` | 4 + new perfect run · P M K | First attempts determine score. Only a perfect run earns the stamp. | Correct a retry and award 6/6. |
| `j3-print` | 5 · I P | Two A4 pages contain name, date, tip, six questions and a separate ordered key. | Place a solution on page one or swap keys. |

### J4–J6 · Voice and Chinese lessons

| Sub-feature | Browser step and extra checks | Acceptance invariant | Regression to catch |
|---|---|---|---|
| `j4-full-passage` | New story case · I E | Read-sheet output and visible captions preserve the whole s16 passage and option order. | Drop the opening while retaining the right answer. |
| `j4-math-turns` | New continuing session · M E K | s17 starts as math in Chinese. Each method request unlocks one distinct hint. | Treat confusion as permission to solve. |
| `j4-live` | 1 · I P M F | Ready state corresponds to a single live socket receiving 16 kHz microphone audio. | Show ready with no frames or a second active mic. |
| `j4-ask-photo` | 2 + new cancel · I M E | A photo request exposes both pickers and cancellation. Cancel closes the pending tool without grading. | A cancelled request submits a photo. |
| `j4-sheet` | 3 · I P E | Panel and spoken confirmation refer to the same uncertain reading. | Mark it wrong before confirmation. |
| `j4-confirm` | 4 · I M K E | A spoken correction updates the matching item once and both sides appear in captions. | Duplicate the tool call or correct another item. |
| `j4-save` | 5–6 · I M K | No writes during an open sheet. Replacement or end flushes each settled sheet once with C's figure references. | Double flush on close. |
| `j4-new-photo` | 5 · I M K E | Replacement resets captions, panels and session context while preserving the previous save. | A late callback republishes the old sheet. |
| `j4-answer-not-command` | New option case · I P M E K | “Take a photo.” as a printed answer is recorded. An actual request opens the camera prompt. | Treat an answer as a command. |
| `j4-options` | New matching case · I P M E | Expanded right column and tool output retain printed order, notes and options until replacement. | Alphabetize the column or retain it for the next sheet. |
| `j5-write` | 2 · I E | The writing tool opens 田 and starts the correct stroke sequence. | Show a stale character or empty animation. |
| `j5-not-an-answer` | 4 · I P E K | A help request returns `not_an_answer` and leaves the active item unmarked. | Classify a genuine answer as help or grade a question. |
| `j5-no-save` | 5 · I M K | Help-only speech leaves attempts unchanged after close. | Flush the help utterance as an answer. |
| `j6-marks` | 1 · I E | A confirmed 语文 item with no calculator check retains its verified model verdict. | Route it through numeric grading. |
| `j6-spell` | 2 · P E | The displayed initial, final, tone position and read-aloud input agree for dà and generated variants. | Put the accent on the wrong vowel. |
| `j6-write` | 3 · P M | Character strokes advance once per action with accurate index and total. | Skip a stroke or advance beyond the total. |
| `j6-explain` | 4 · I E | The selected item receives the matching Chinese hint and explanation. | Use the neighboring item's response. |

### J7–J10 · Parent controls, history and evaluation

| Sub-feature | Browser step and extra checks | Acceptance invariant | Regression to catch |
|---|---|---|---|
| `j7-switch` | 2–3 · I M | Confirmed grading settings survive reload without changing practice settings. | A failed write displays success. |
| `j7-next-grade` | 4 · I M E | The next uncached grade uses the selected provider and its usage record agrees. | Reuse the old provider's cache entry. |
| `j7-record` | 5 · I P | Grade filtering displays the recorded model per call, newest first. | Show today's setting on historical calls. |
| `j8-compare` | 2 · I P F E | Each selected model has its own summary and item disagreements, including partial results. | Collapse a missing result into agreement. |
| `j8-truth` | 3 · I P M | Editable prefilled answers round-trip to an isolated synthetic standard. | Persist the prefill over an edit. |
| `j8-rerun` | 4 · I P E K | Selected models rerun against saved truth. Both views show the independently counted fraction. | Remove a hard item from the denominator. |
| `j9-costs` | 1–3 · I P | Child, per-sheet and lab totals match seeded calls. Date, purpose, model, type and result filter before paging. | Count a cache hit as another paid sheet. |
| `j9-trace` | 4 · I P M | Twenty-row pages remain newest first and URL state survives back and reload. | Preserve an invalid page after a filter change. |
| `j9-dashboard` | 5 + C · I P M K | Date and subject affect both KPIs and history. History-only filters leave KPIs intact. Each original figure opens on the correct row. | Merge same-text diagrams or swap thumbnails. |
| `j9-empty` | 3, 6 · I M | Empty filters show zero and the correct empty message. Clearing restores records. | Retain a stale row or total. |
| `j9-phone` | 7 · P | All three lists, controls and figure zoom remain usable at 390px with long data. | Introduce horizontal overflow or hide a control. |
| `j10-rows` | 1, 4 · P E | 算式 and 答 are distinct rows for a shared printed number, also on phone. | Group by number alone. |
| `j10-truth` | 2 · I P | Editing one saved step leaves the other step and labels intact. | Write both values to the same key. |
| `j10-score` | 3 · I P K E | Every step scores against its own truth even when model output is reordered. | Swap step identities while keeping aggregate accuracy. |

### J11 · Photo reading

| Sub-feature | Browser step and extra checks | Acceptance invariant | Regression to catch |
|---|---|---|---|
| `j11-full-passage` | New s16 case · I P E | Preserve the story opening, full text and ordered options. Show underscores but speak “blank”. | Clip the opening or speak the underscores twice. |
| `j11-worksheet-6q` | New s18 case · I P E K | Show both knowledge boxes and all six distinct questions in printed order with correct choices. | Duplicate Q2 in place of Q6. |
| `j11-progressive-math` | New s17 turns · M E K | Translate first. Meaning and confusion stay at translation. Method requests advance one step each. | Repeat a hint or reveal the equation early. |
| `j11-concise-explain` | New teaching and completion cases · P E | At most two short sentences with the right closing for teaching, intermediate success or final success. | Append another question after final success. |
| `j11-first-answer` | 8–9 + B/C · I P M K | Typed, tool, direct speech and manual saves preserve first answer, key, source, figure and one repeat increment per later miss. No vocabulary write. | Late help overwrites manual review or a first success creates a miss. |
| `j11-pending` | Existing progress case, add numbered steps · I M K | Pending work shows progress and blocks duplicate actions on desktop and phone. | Two taps dispatch two requests. |
| `j11-photo` | 1, 5 + C · I P F M E | Picking starts extraction. Retry reuses the photo, focus reorders correctly and failures give a visible recovery path. | A late response replaces a newer photo or binds its crop. |
| `j11-questions` | 3 + new focused subpart · P M E | Every card shows position, printed label, open options and appropriate reading. Navigation ends on the last item. | Merge 2(1) and 2(2) or lose the preceding passage when starting at 20. |
| `j11-points` | 1 + new math control · P M E | Non-math boxes precede questions in order. Math methods wait for a request. | Jump over the second box or teach an unsolicited method. |
| `j11-meaning` | 2 · M E | One action reaches the current sentence meaning without a keywords detour. | Show the previous sentence's meaning. |
| `j11-follow-up` | 2, 4 + new bare option · I M E K | Text and voice stay on the active question. Bare answers get one checked response. Active voice disables duplicate start. | A missing or repeated tool call suppresses or doubles the verdict. |
| `j11-auto-mode` | New A + existing reload cases · M K | Persist the toggle. A natural eligible read starts listening once. A confirmed next invitation advances once and the last item has no next invitation. | Suppress listening after Next → Read or reopen with auto off. |
| `j11-audio-owner` | Existing interruption and A→B→A cases + A · M K | Only the current playback owns audio. Ordinary manual interruption stays stopped. The eligible navigation handoff in A resumes once. | A retired completion opens a second mic or blocks the new photo. |
| `j11-turn-actions` | Polite next, repeat and help cases · P M E K | One intended playback per turn. Help replaces pending advance. Navigation and rereading leave attempt rows unchanged. | Interpret a retry confirmation as a new answer. |
| `j11-english-fills` | Existing contextual cases + B · I P M E K | Ground dialogue, auxiliary, spelling and passage fills. Preserve ambiguity and word help. Confirm manual versus automatic receipt text only after saving. | Accept a negated guess or report a failed manual save as automatic success. |
| `j11-voice-question` | 4, 5 + A · I P M F E K | Socket focus, auto flag and spoken question follow the visible item. Unheard speech, ASR failure, stall and disconnect are visible. | Send focus after speech or suppress the recovery notice. |
| `j11-notebook` | 6–7 · I M | A saved word moves from 还不认识 to 已学会 across reload and seeds the chosen practice topic. | File a review question as vocabulary. |
| `j11-teaching-context` | New question with linked note · I P E | Observe the explanation on screen and independently inspect synthetic provider input for the correct question's teaching note. | Omit the relevant note while retaining an unrelated note. |
| `j11-video` | 1 + new voice-tool case · I M E K | Saved opt-in controls both the five-second button and tool. Off blocks both immediately. | A live session uses a stale enabled value. |

### J12–J15 · Selection, grading and history

| Sub-feature | Browser step and extra checks | Acceptance invariant | Regression to catch |
|---|---|---|---|
| `j12-variant` | 1 · I P | Filter the requested 移多补少 variant before paging and round-trip it through the URL. | Filter only the current page. |
| `j12-select` | 1–2 + eleven-selected · P M | Selected mistake IDs survive resize and page changes, including equal-text figure rows. | Replace a selected ID with a visible row index. |
| `j12-saved-prompts` | New cross-page lifecycle · I P M | Save, apply and delete the exact custom prompt across dashboard and knowledge after reload. | A deleted prompt remains selectable on the other page. |
| `j12-practice` | 3 + eleven-printed · I P E | Carry every selected original, student answer and correction into generation. Render the requested printable count. | Truncate at ten selections or mix up the corrections. |
| `j13-expressions` | 1 · P E K | Verify the entire expression, target and requested operation against independent arithmetic. | Accept only the first operand or a wrong operation. |
| `j13-options` | 2 · P E | Confirmation preserves printed labels and exact top-to-bottom wording. | Sort by letter or drop an unlabeled choice. |
| `j13-matching` | 2–3 · I P E K | Keep both crossing lines and score each confirmed endpoint exactly once. | Swap endpoints or count a line twice. |
| `j14-edit` | 1 + C · I P F M K | Valid answer and date edits persist with updated statistics and the original figure. Reject calculator conflicts atomically. | Save a contradictory verdict or detach the crop. |
| `j14-single` | 2 + C · I M K | Cancel changes nothing. Confirm removes only the selected attempt and revokes its figure access. | Delete on cancel or remove a shared surviving crop. |
| `j14-bulk` | 3 + C · I P F M K | At 390px the confirmation count matches selected IDs. Remove exactly those rows atomically and refresh the filtered list. | Delete an off-page item or partially commit an invalid batch. |
| `j15-unanswered` | 1 · I P K | Five cleared readings create no attempt writes or summary changes. | Count an unanswered item as wrong. |
| `j15-typed-help` | 2 · I P M E | Repeated help returns guidance on the same item without consuming attempts. | Record the second help request as a guess. |
| `j15-answer-after-help` | 3–5 · I M K | The first real answer after help counts once. A real first miss survives exit and later correction. | Upgrade a missed first try or add a duplicate. |

### J16–J18 · Worksheets, video and recovery

| Sub-feature | Browser step and extra checks | Acceptance invariant | Regression to catch |
|---|---|---|---|
| `j16-lesson` | 1 · I P F | Long notes, newlines, emoji and backfilled dates survive save, search and reload. | Clip the note or replace its date on edit. |
| `j16-links` | 2 · I M | Removing and restoring a link updates dashboard counts and the exact target after reload. | Attribute a miss to the wrong topic. |
| `j16-selection` | 3 · P M | Three topics selected on separate pages survive resizing to phone. | Keep only the last page's selection. |
| `j16-worksheet` | 4–5 and English 1–2 · I P M E K | Preserve topic IDs, submission, 12 math and 8 English items, mixed formats, language and safe Key Points in preview, regeneration and A4 PDF. | Leak a solution or satisfy Key Points with Study Tips. |
| `j17-off` | 1 · I M K | Disabled video hides controls and produces zero provider requests. | Dispatch a request from a hidden action. |
| `j17-toggle` | 2 · I M K | Saved settings, status endpoint and reloaded UI agree after enabling and disabling. | Keep a stale enablement after revocation. |
| `j17-check` | 3 + new polling case · I P M F E K | One opted-in tap sends the opened item's topic and advances from pending to the scripted result. | Duplicate a request or show a previous task's result. |
| `j17-practice` | 4 · I M K | The enabled button appears under the relevant hint only after a miss. | Expose it before answering or after opt-out. |
| `j18-stall` | 2 · I M E K | A fake clock checks the eight-second threshold. The browser shows the recovery notice once after silence. | Let a cancelled frame clear the deadline. |
| `j18-same-photo` | 3–4 · I M E K | Reconnect on the same five questions with clean captions and mute preserved. Clear the notice after new speech. | Reopen the wrong sheet or accept retired audio. |
| `j18-counted-once` | 5 · I P M K | The final check contains five distinct saved questions and the corrected answer, including prior partial saves. | Append four stale rows or collapse two distinct items. |
