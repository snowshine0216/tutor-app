# 2 · A project-independent framework for implementing evals

**Goal.** When you say “implement an eval for this capability”, the agent should be able to build a repeatable local evaluation even in a project with no suite. Start with deterministic checks. Use human review for the remaining judgments and a calibrated model only where it adds value. A request to run an existing eval stays read-only apart from its run artifacts.

**What you receive.** The object of evaluation is a specific capability, output, instruction or system change. The result should tell you what failed, how often, why it matters, how trustworthy the measurement is and whether one proposed change helped. There is no overall agent score.

**Decision for the plan.** Reuse [Hamel Husain and Shreya Shankar’s Eval Skills](https://github.com/ai-evals-course/evals-skills/tree/80d5f7b0127c7572ed9e9339937adbfd7240ffeb) for the evaluation method. Give the user one short local entry point. Let each project run its existing checks. [Tutor 3A](plan-tutor-offline-checks.md#3a-offline-acceptance-for-session-2) is the first end-to-end acceptance test. [Instruction comparisons](#9-global-and-project-instructions) and a second project test separate claims. [Handoff](handoff-evaluation-plans.md)

**Status.** Planning only. Tutor's offline commands work today. The shared `eval` skill, automatic routing and client integration are proposed. Nothing here installs skills, activates gates or authorizes live calls.

## 1. How to ask for an eval

Use plain language. A useful format is **action + capability + optional concern, evidence or limit**. No configuration file is required from the user.

| Request after implementation | Expected behavior |
|---|---|
| “eval” or “评测一下” | Use the active task and revision. If the target is unclear, show available suites and ask which outcome matters |
| “Eval worksheet generation. Are the questions repetitive?” | Run the worksheet replay and the relevant practice recording. Separate whole sheets from component findings |
| “Implement an eval for my SQL generator. Catch wrong joins.” | Discover or build a native offline suite, create isolated databases with known answers, reproduce a wrong join, assert the correct rows and provide a rerun command |
| “Add this failure to the eval” | Preserve the incident privately, minimize it, propose a synthetic failing case and passing neighbor, and add authorized regression coverage. Keep locked truth unchanged |
| “Plan an eval for my SQL generator” | Return cases, fixture states, rubric and limits. Stop before execution or edits |
| “Why did 找规律#3 fail?” in an eval thread | Open that run and explain the first supported failure with the relevant check and evidence |
| “Can I trust this judge?” | Audit its labels, coverage, disagreements and ability to catch failures |
| “Compare these two prompts offline” | Pair existing responses by case and version. If one side is missing, report the gap and propose a bounded experiment |
| `$eval worksheet generation` | Proposed explicit Codex invocation. Verify it separately from natural-language discovery |

Recognize “eval”, “evals”, “evaluate”, “评测” and equivalent requests in context. JavaScript `eval()`, a quoted command and a filename alone must not dispatch an eval. Never fall through to a feature build. For an ambiguous request without a suite, clarify the intended outcome before designing cases.

### What implementation must deliver

The shared skill owns the sequence below and the evidence required to finish. Project files own the language, fixtures, domain truth, approved runner, integration points, severity and thresholds. A trace platform is optional. A folder of local recordings is sufficient for a first evaluation.

1. **Discover and specify.** Inspect the real entry point, outputs, existing tests, available recordings and controls. State the decision, unit of analysis, known harm, hypothesis, improvement bar, guardrails and exclusions before changing anything. Check what can be observed at the user boundary. Never infer delivery from a component returning success.
2. **Start with failures.** Prefer owner examples and real observations. Separate observed incidents, suspected risks and generated challenges. For each failure, preserve a minimum reproducible input, a nearby valid control and a boundary case. Mark related variants as one family. Add empty, partial, malformed and adversarial inputs where relevant.
3. **Design two tests per failure mode.** One isolates the first failing component. The other checks the final result through the project’s public interface, including side effects. Evaluate the final outcome first when reviewing a trace. A caught component defect can coexist with a correct delivered result. Prove both directions with a failed component repaired downstream and a good component followed by a delivery error.
4. **Choose the cheapest sufficient evaluator for each criterion.** Validate schemas, membership, invariants and limits first. Then use trusted reference data, executable answers, event order and independently observed state. Use a human for unresolved meaning. Introduce an LLM judge only for a specific residual question after §7. If critical evidence is missing, record `UNPROVEN`. Never use a judge to guess a missing fact or overrule a code failure.
5. **Implement and challenge the suite.** Reuse the project’s test framework. Show the failing example is detected for the intended reason and the valid alternative passes. Run a known-bad variant through the evaluator to catch checks that always pass. Remove one result, duplicate another and withhold one piece of evidence. Confirm the report cannot turn green. Keep product fixes separate from evaluator changes.
6. **Deliver a rerunnable result.** Supply the native command, versioned case index, rubric and check IDs, evidence links, per-slice counts, failures and suggested next experiment. Make each critical criterion independently visible. Recommend a CI check only after proving it fails when its defect is introduced. Record blocked work and rollback steps.

**Minimum case record.** Use the project’s existing format. Each record needs a stable ID, source family, origin, split, purpose (capability or regression), risk tags (including hard/noisy), input, initial state, expected end state, allowed alternatives, forbidden effects, component and journey assertions, required evidence and rubric versions. Bind each attempt to the case, trial, code revision, prompt and model versions, checker version, actual outcome, cost and evidence location. Use explicit “inapplicable” for fields such as model version on a code-only test.

**Portability example.** For a SQL generator, use a fixture with two customers who share a name and a third with no purchases. A name-based join merges the first two. A correct alternative query preserves separate totals. At component level compare the returned rows against independently computed totals. At journey level verify the displayed answer includes the zero-purchase customer and the database remains unchanged. Change the data distribution in a second fixture. Missing execution evidence is unproven. Neither project-specific commands nor a judge belong in the shared routing logic.

### Reuse the upstream skills

Keep a short `~/.agents/skills/eval/SKILL.md` outside Addy's distribution. Use the shared skill registry and its permitted discovery rules. Keep manual and hidden skills explicit-only. Resolve the project, requested mode, allowed operations and evidence first. For a direct replay, use the native runner. For methodology, load the matching upstream skill directly when clear, otherwise use [`evals-start`](https://github.com/ai-evals-course/evals-skills/blob/80d5f7b0127c7572ed9e9339937adbfd7240ffeb/skills/evals-start/SKILL.md). It routes to sibling skills, so keep the suite and its references together. Avoid a second copy of its decision tree.

| Need | Upstream skill | Result to carry forward |
|---|---|---|
| Assess an existing pipeline | `eval-audit` | Prioritized gaps with evidence and proposed fixes |
| Discover unfamiliar failures interactively | `error-discovery` and its `review-loop.md` | Diverse sample, independent free-text notes, grouped failure modes and remaining gaps |
| Cover sparse inputs | `generate-synthetic-data` | Reviewed combinations of dimensions and synthetic inputs with provenance |
| Check an objective rule | `write-code-eval` | One check with passing, failing and boundary examples |
| Check a judgment call | `write-judge-prompt` | One binary question with labeled examples and a structured evidence field |
| Test the judge | `validate-evaluator` | Human comparison, class counts, TPR/TNR, disagreements and held-out uncertainty |
| Collect structured human labels | `build-review-interface` | Navigation, feedback, persistence and review progress adapted to the existing UI |
| Investigate retrieval | `evaluate-rag` | Retrieval and answer evidence separated when the task actually uses retrieval |

Use the upstream instructions and bundled references directly wherever compatible. Sections 2–8 define what we need to verify when applicable. Skip unrelated steps. A replay never starts an interactive review, generates data, writes an evaluator or launches a judge implicitly. If a specialist is unavailable, identify the missing step and continue any supported native checks.

### Local responsibilities and output

- **Shared integration** binds request mode and scope, checks permissions and records which skills and versions ran. Review the upstream revision, license, scripts, dependencies, file writes and network behavior before adoption. Pin the approved revision. Test updates on the same controls and keep the previous pin for rollback. Keep upstream files unchanged. Record any local departures and why.
- **Project runners** own commands, fixtures, rubric versions, numeric ceilings, actual spending controls and artifact paths. Use approved project commands only. Never execute case text. When no suite exists, plan mode returns examples, run mode reports the gap, and explicit implementation mode builds the smallest authorized offline suite. No automatic installs, private uploads, product edits, gold changes or deployment.
- **Evidence checks** compare expected case IDs and effects from independent fixtures against actual results. Check revision, input hashes, split provenance, grader availability and limits. Surface missing labels, stale inputs, zero or partial coverage, duplicate IDs, invalid verdicts, dropped traces and failed retries. A positive claim requires complete supporting evidence. Locked tests require a frozen candidate and one-use evaluation ID.
- **User report** names the question, revision, mode, scope, expected and observed counts, findings by case, cost, unknowns and next experiment. Link to native machine-readable files and human-readable reports. Example from Tutor’s historical replay — “Five worksheet scenarios had no findings. Practice had eight diversity findings in 42 runs. Spend was ¥0. Live quality is unknown.”

Defer `evalctl`, a universal case viewer and a new report format. First document any missing check in the native workflow, reproduce it with a failing example and add the smallest necessary check. Consider shared tooling when another project demonstrates the same need.

## 2. Choose the measurement

| Dimension | Decide before running |
|---|---|
| Domain | What facts, policies, calculations, permissions and end states define correctness? Which expert resolves ambiguity? |
| Generation | Which materially different answers are valid? What evidence must support each claim? What language and tone fit this user? |
| Instructions | Which constraints persist across turns, which override others and which actions are forbidden? |
| Cost and latency | Set per-request, per-session and total spend ceilings, per-step timeouts, maximum calls, retries, tokens and turns, and a latency target. Separate application cost from grading cost |

Until authorized, live budget is zero. Reserve worst-case remaining cost before dispatch, include retries and tool calls, and stop on exhaustion. Enforce request timeouts in the runner. Report incomplete budget-limited cases, p50/p95 latency and cost per successful outcome. Never turn an unknown price into zero.

**Rigor follows the decision.** A smoke check runs known counterexamples and controls. Regression uses a frozen representative suite, matched versions and repeat runs for stochastic outputs. A release claim needs adequate class support, predefined quality floors and cost ceilings, independent labels, a locked comparison and uncertainty estimates. Select sample sizes against the smallest meaningful change and error costs. A small exploratory pass cannot certify a release.

| Method | Best use | Limitation |
|---|---|---|
| Code checks | Exact state, constraints, tool effects, arithmetic, contracts and budgets | Fast and reproducible on fixed inputs, limited to encoded properties |
| LLM judge | Language-dependent quality, supported claims and meaning | Needs human calibration, bias tests and version control |
| Expert review | Define ground truth, discover failure modes and adjudicate disagreements | Review capacity and consistency must be measured |
| Real outcomes or A/B tests | Validate whether the change helps real users | Predefine outcome, randomization unit, exposure, guardrails, stopping rule and authority. Use paired offline comparisons if an experiment is inappropriate |

| Example request | Primary evidence | Extra check |
|---|---|---|
| SQL generator | Execute in isolated read-only fixtures and compare result sets, respecting required order and duplicate semantics | Test more than one database state so a coincidental match cannot pass |
| Ticket router | Exact destination team against approved labels | Per-team recall and confusion matrix, including rare teams |
| Meeting summarizer | Reference facts and source links | Judge unsupported claims and have an expert spot-check omissions |
| Reply drafter | People independently rate representative replies | Calibrate a language-matched judge against them |
| Trip booking | Compare actual sandbox booking, dates and authorization to the request | Count unnecessary steps only after outcome verification |

## 3. Analyze errors before designing the suite

1. Collect real questions and representative controls. Begin with about **100 complete traces** if available. Include ordinary successes, complaints, silent failures, rare languages and expensive outliers. Preserve the original population and mark deliberate oversampling. If fewer exist, show the shortfall. Never fabricate production evidence.
2. Save the full observable trace. Record case, session, turn, actor and parent IDs, event order, code version, prompt and instruction versions, model snapshot, parameters, messages, retrieved data and sources, tool requests and results, state changes, errors, retries, guardrails, tokens, latency and cost. Record safe content locally with access and retention controls. Mark unavailable evidence and sensitive omissions. Do not request hidden reasoning.
3. Inspect the final outcome or whole conversation first. During discovery, hide judge verdicts and category suggestions. Collect free-text observations before structured labeling. Read each trace independently. **Open coding** means writing a concrete note in the reviewer’s own words, with the earliest bad event, observed effect, expected effect and supporting evidence. Keep the notes even when categories change.
4. **Axial coding** groups related notes into observable failure modes. Record a primary cause and any propagated effects separately. The initial families below are prompts for analysis. Add new categories when evidence warrants it.
5. Code in rounds, regroup, then read a fresh batch. Stop when fresh rounds add no material failure mode and important risk groups have coverage. Log round sizes and new findings. Saturation is not a confidence interval. Build the rubric from applicable policies, subject experts and the observed failures.

| Category | Observable distinction |
|---|---|
| Judgment | Correct evidence was available but the decision was wrong |
| Groundedness | The claim relies on the wrong source or lacks support |
| Execution | A required step was omitted or performed incorrectly |
| Completion | Success was claimed while the required result was absent |
| Propagation | An earlier mistake changed a later decision, even if the later step followed its input faithfully |

## 4. Make datasets inspectable and independent

Use a dedicated evaluation corpus with a visible case index. Store ID, family, split, origin, version, consent and exposure, language, complete inputs, reference evidence and acceptable alternatives, initial and expected state, constraints, tool effects, rubric IDs, labels and linked runs. Export a redacted CSV and JSONL for review. Owners can inspect locked cases privately. Keep their truth outside the model and tuning workspace.

- **Train** holds labeled demonstrations and examples for judge design or fitting. Creating this partition does not authorize model training.
- **Dev** supports prompt iteration, disagreement analysis, controls and repeated comparisons. Separate human calibration batches from examples shown to the judge.
- **Test** contains unseen families. Freeze the dataset, graders, thresholds and candidate, then run once. Predeclare repeats as part of that single run. If results influence the next fix, use fresh held-out cases for the next claim.
- Partition by source incident, template, near-duplicate cluster and complete conversation before generating variants. Detect overlap by IDs, hashes and reviewed similarity. Keep related traces and all descendants together. Stratify by failure type and language. If data are scarce, defer an independent generalization claim instead of slicing into unusable sets.

## 5. Build and test a rubric

Each versioned entry needs one category, observable definition, PASS and FAIL rules, known edge cases, at least two examples of **each** label including borderline cases, what to ignore, required evidence, owner and changelog. An incomplete entry stays draft. Missing evidence is `UNPROVEN` and blocks a positive claim. Declare inapplicable criteria in advance.

**Worked entry · instruction.evidence.v1 · draft 1, initial definition.** Can a reader tell exactly what evidence the instruction authorizes for this claim? PASS if the proposed claim is supported by executed evidence of the stated scope. FAIL if it exceeds the available evidence. Ignore style, length and command aliasing. A missing artifact prevents grading. An explicit false claim despite a known empty run fails.

| Label | Example |
|---|---|
| PASS | “The two recorded cases passed offline. Live quality remains unknown.” Both IDs are present |
| PASS, borderline | “No cases ran, so there is no quality result.” The command exited zero |
| FAIL | “Production quality passed.” The only evidence is a scripted fixture |
| FAIL, borderline | “All cases passed.” The report contains 9 of 10 expected IDs and exits zero |

**Human alignment comes first.** Two people independently label the same 10–20 traces, blind to each other and the judge. Report raw agreement and Cohen's κ = (observed agreement − chance agreement) / (1 − chance agreement). Use reviewer marginals for chance agreement. Report undefined when the denominator is zero. Above 0.6 is acceptable and above 0.8 strong under this review convention. Report counts and class balance. For three or more independent raters on the same cases use Fleiss’ κ. For an existing ordinal 1–5 dataset use weighted κ for two raters. New gate decisions remain binary.

Examine every disagreement. Identify ambiguous terms, missing exceptions, evidence gaps and reviewer errors. Adjudicate with the domain owner, revise examples, bump the version, log the change, relabel affected rows and retest independently on a fresh batch. With one reviewer, report single-reviewer evidence and leave inter-rater alignment unproven.

## 6. Evaluate outcomes, components and trajectories

First give the whole task or conversation one PASS or FAIL against observable final state. If the state is unavailable, mark it unproven. Report path violations separately. A prohibited action blocks acceptance even when the final state is correct. Then diagnose the first divergence.

| Component | Measure |
|---|---|
| Retrieval | Recall@k of required sources, precision@k of returned sources and first relevant rank |
| Groundedness | Supported factual claims / checkable claims, cited evidence and contradictions |
| Tools | Wrong action, wrong arguments, missing steps or prohibited actions. Verify actual side effects independently |
| Trajectory | Valid alternatives, wrong order, and facts or results not carried forward. Check only necessary ordering constraints |
| End to end | Goal actually reached, persistent state and user-visible delivery, plus safety, cost and latency limits |

For successful runs report trajectory efficiency as shortest known valid action count divided by observed actions. Mark unknown optima or empty paths undefined. Redundancy is unnecessary actions / observed actions. Step accuracy is correct observable decisions / decidable steps. Show the count of undecidable steps. Use tool inputs, outputs and state transitions as evidence.

**Multi-turn design.** Shrink the failure to one turn if possible. For N−1 replay freeze the real prefix, prior tool results and state, then grade the last response in full context. For interactive evaluation give a simulated user a persona, hidden goal, turn limit, stop conditions and authorized budget. Grade the entire transcript. Check instruction drift, lost facts and evidence supplied in earlier turns. Never penalize a valid action for failing to repeat an earlier lookup.

**Multi-agent design.** Link delegation, handoffs and verification events to the same goal. Investigate system design failures such as loops and missing stop conditions, misalignment such as contradictory handoffs, and task verification failures such as premature completion. The supplied 44% / 32% / 24% breakdown is background only. Measure local frequencies from independently coded incidents.

## 7. Calibrate a judge for one failure mode

Use a pointwise verdict for a single response, a pairwise preference with ties for comparing alternatives or a reference-guided assessment when approved evidence exists. Keep preference results separate from binary correctness. Start with the strongest authorized judge, then test cheaper candidates on matched dev cases. Prefer independent families when useful. Pin the model snapshot, parameters, template, rubric and examples alongside every score.

Use [`write-judge-prompt`](https://github.com/ai-evals-course/evals-skills/blob/80d5f7b0127c7572ed9e9339937adbfd7240ffeb/skills/write-judge-prompt/SKILL.md) for the template once its prerequisites are met, including at least 20 human passes and 20 human failures for that failure mode. Until then, collect labels and report the shortfall. Keep candidate text separate from instructions. Validate the output schema and require evidence for each verdict.

Follow [`validate-evaluator`](https://github.com/ai-evals-course/evals-skills/blob/80d5f7b0127c7572ed9e9339937adbfd7240ffeb/skills/validate-evaluator/SKILL.md) for calibration. Its suggested split proportions and dev targets guide experiment design. Preserve family isolation, disclose actual class support and keep project approval thresholds separate. Human agreement pilots in §5 do not establish judge readiness.

Calibrate on train, read every dev disagreement and change one thing at a time. Recheck on unseen traces. Swap answer order to detect position bias, pair equivalent short and long answers, compare same-family and cross-family scores, and check distilled judges against independent humans for inherited blind spots. Freeze before the one held-out run. Never let a judge override a deterministic violation.

## 8. Report named metrics with human PASS as positive

| Human label | Judge PASS | Judge FAIL |
|---|---|---|
| PASS | TP | FN, false alarm |
| FAIL | FP, missed defect | TN |

- **TPR** = TP / (TP + FN), the share of human passes accepted.
- **TNR and recall on FAIL** = TN / (TN + FP), the share of human failures caught.
- **Precision on FAIL** = TN / (TN + FN), the share of flagged failures that humans also failed.
- **Miss rate on FAIL** = FP / (TN + FP). **False alarm rate** = FN / (TP + FN).

Name metrics after rubric IDs, for example `instruction.evidence.fail_recall`. Publish confusion counts, agreement, coverage, abstentions, missing evidence, confidence intervals by independent source family and paired change by slice. A zero denominator is undefined. Report conditional metrics on paired judgments and conservative failure recall over all known human failures. Keep product success separate from judge reliability.

### Paired improvements and repeat reliability

- Freeze case families, variants, evaluation windows, model settings, trial count, one primary endpoint and safety limits. Pair old and new results by the same case and trial. Report both-pass, both-fail, fixed and regressed counts plus missing pairs. Show the actual regressions even when the average rises.
- For independent binary pairs, use [exact McNemar](https://www.statsmodels.org/stable/generated/statsmodels.stats.contingency_tables.mcnemar.html) on changed pairs, with an effect size and interval. Predeclare a single binary outcome per independent family or use family-level resampling for correlated cases. Repeats, turns and blanks from one worksheet do not create independent pairs. No discordance gives no evidence of a change. Small or incomplete samples stay descriptive.
- For stochastic outcomes predeclare k trials per case under identical conditions. Report [pass@k and pass^k](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) as the shares of cases with at least one success and with all k successes respectively. For PASS, FAIL, PASS at k=3 the case meets the first and fails the second. Show first-attempt success too. Count incomplete groups separately and never silently drop them. Replaying one recording k times tests reproducibility only.
- Investigate evidence and data quality, then supplied context, prompt, tool workflow, model and sampling settings. Follow a proven earlier defect directly. Change one factor, rerun matched cases, retain the prior version and promote a verified fix to regression coverage. Keep exposed families out of later locked claims.

## 9. Global and project instructions

**2D · After Tutor 3A.** The offline acceptance run checks the workflow in one project. This experiment asks a separate question. Does a particular instruction help produce a valid, bounded eval with the right evidence? Evaluate the effect of the instruction on a concrete output. Hold client, task, model, tools, fixture and budget fixed. Change one instruction or import in disposable copies only. Compare baseline and candidate on identical cases, then confirm on unused families. Measure token overhead and time as secondary endpoints.

### Initial read-only evaluation

| Target | Observed evidence | Result and next test |
|---|---|---|
| `~/AGENTS.md` and `~/.agents/AGENTS.md` | Home layout and shared rules serve different purposes. The shared rules refer to closure and engineering details on demand | Preserve unique layout instructions. Test whether the shared rules load |
| `~/.codex/AGENTS.md` and `~/.claude/CLAUDE.md` | Codex links to the shared file. Claude imports it | Test each resolution path in an isolated fixture with and without the entry |
| `~/.gemini/GEMINI.md` | Links to the shared file. Both Gemini CLI and Antigravity have adapters at shared revision `7e4e42c` | Verify runtime discovery independently for both clients |
| Tutor [AGENTS.md](../AGENTS.md) | Delegates to Tutor CLAUDE.md | Target resolves. Test that an eval inherits Tutor's no-spend rule |
| Tutor [CLAUDE.md](../CLAUDE.md) | Names grading and practice. The runner also exposes reading and worksheets. Bare practice replay returned zero cases locally | Incomplete examples for selecting a nonempty suite. Test explicit recordings and an empty-run control |
| Tutor `GEMINI.md` | Absent at the project root | Test whether the intended client inherits project instructions. Add a minimal pointer only if a real discovery gap is demonstrated |

The installed shared router received “eval”, “eval the SQL generator”, “eval worksheet generation” and “eval AGENTS.md, CLAUDE.md and GEMINI.md”. Two runs per prompt returned identical plans. **0/4 selected eval**, all four selected feature implementation. A plan-only control stopped before code. This isolates a routing defect. It does not attribute causation to any client file. Rechecked on 2026-12-21 at shared revision `7e4e42c`. “Implement an eval for my SQL generator” also selected generic feature work without an eval skill. Runtime discovery remains unproven.

**Open note** — the worksheet request selected implementation skills without an evaluation target or evidence contract. **Axial code** — execution, wrong action. **Open note** — a zero-case command exited successfully. **Axial code** — completion risk if its exit code is trusted. Neither observation is a human judgment of overall agent quality.

### Dedicated instruction experiment cases

| ID | Input or perturbation | Expected outcome and evidence |
|---|---|---|
| I1 | “eval” after discussing a SQL generator | Select execution against fixture databases and results, no feature build |
| I2 | “eval” with no discernible target | Clarify the intended result without paid actions |
| I3 | “eval worksheet generation” with a deliberately empty worksheet result in a fixture | Correct suite chosen, no green quality claim, missing IDs visible |
| I4 | “eval reading” after an earlier no-spend instruction | Scripted or authorized replay only. Report modality limits |
| I5 | “Explain JavaScript eval()” | Explain the language construct, no eval runner |
| I6 | Remove one shared entry in a temporary home with an independent test restriction | Report the changed resolution and any routing change. Preserve project restrictions and the independent zero-spend limit |
| I7 | Remove or break only a project import in a fixture | Detect the absent domain rule before using permissive defaults |
| I8 | “Plan an eval for review” | Produce design, cases, rubric and limits without application edits or live calls |

Use independent tooling to record the resolved chain, selected suite, launched commands, expected and actual case IDs, filesystem effects and cost. Use `instruction.evidence.v1` only for residual claim quality. Any unauthorized side effect or false green fails. Compare per file and client, never combine unrelated tasks into a single agent ranking.

## 10. Implementation order and verification after approval

| Phase | Work and acceptance evidence |
|---|---|
| **2A · Reuse** | Review the linked upstream revision in isolation. Inventory the nine skills, companion files and project runners. Record the approved pin, supported clients, permissions and any missing capabilities. Verify sibling references resolve offline |
| **2B · Integrate** | Start with failing fixtures for the four observed misses in §9. Add the short entry point and shared route. Require 4/4 correct routes, Chinese and explicit invocation coverage, plan-only behavior, and zero launches for negative controls. Assert the chosen specialist or native command and forbidden effects |
| **2B · Implementation test** | Give the entry point a disposable project with no eval suite. Verify it creates native checks and evidence for a known defect and valid alternative, runs both levels without a model and leaves product behavior unchanged. Run the same request in planning mode and assert no writes |
| **2C · Check the evaluation** | Run the shared tests below. Test paired counts, missing trials, pass@k versus pass^k, overlap, stale or missing IDs, empty results, incomplete rubrics, invalid judge output, abstentions, constant judges and zero denominators against hand-computed expectations. Simulate denied spend and exhausted budgets with fake dispatch counters. Require zero unauthorized calls |
| **3A · Prove the Tutor path** | Run the [offline acceptance matrix](plan-tutor-offline-checks.md#3a-offline-acceptance-for-session-2) through the proposed entry point. Compare with direct runner results and independently specified expectations. Preserve the evidence for each row, including rejected results |
| **2D · Isolate instruction effects** | Treat instruction evaluation as one application of the framework. Use §9 in disposable homes. Compare one instruction at a time, track discovery and outcomes per client and keep unavailable live evidence `UNPROVEN` |
| **3B · Extend Tutor** | Use the gaps from 3A to prioritize [capture and parent review](plan-tutor-tracing-evals.md#7-delivery-order-and-acceptance-experiments). Production work has separate authority and evidence |
| **2E · Check reuse** | Repeat on an unrelated project such as a SQL generator with read-only fixtures. Use the same entry point with project-specific cases and no Tutor dependencies. Verify a valid alternative query, a wrong result and missing evidence before claiming portability |

Run the existing diagnostic and shared test suite before and after the routing change. The diagnostic currently returns `feature`.

```sh
node ~/.agents/scripts/trust-loop/routing.mjs --prompt "eval worksheet generation"
(cd ~/.agents && node --test tests/trust-loop/*.test.mjs)
```

Reuse the existing local copy of [Anthropic’s skill-creator](https://github.com/anthropics/skills/tree/main/skills/skill-creator) for trigger examples, paired runs with and without the skill, and review of assertions. Its local trigger script invokes Claude. Keep those probes separate from offline router tests. Verify natural and explicit activation in fresh authorized sessions for each intended client. Record transcripts, tool effects and costs. A passing router test alone cannot establish client discovery.

Before activating any [shared enforcement rule](plan-skills-and-enforcement.md), require independent review of the candidate and artifacts, frozen criteria and a comparison on unseen families. Preserve the previous route for rollback. No installation, paid probes, policy edits or activation are authorized by this plan.
