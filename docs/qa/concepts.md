# Agent verification and evaluation: concepts, decisions, and how to reuse them

A study guide for `docs/SPEC-qa.md`. Each section has the concept, why it matters, how this repo applies it, and the
alternatives we rejected. Section 7 turns it into a recipe for other projects, and section 8 assesses pstack.

---

## 1. The problem in one paragraph

An agent writes code fast, and checking that code is now the slow part. If the only reliable check is "the parent
looks at it", the parent becomes the bottleneck, and running more agents just piles up unchecked work. The goal is to
make checking **cheap, automatic, and independent of the agent that did the work**. Then your attention goes only to
the few decisions that cannot be undone. Everything in the spec serves that sentence.

> 中文：AI 写代码很快，真正慢的是"确认它写对了"。目标是让确认这件事便宜、自动、而且不由写代码的那个 AI 自己说了算；人只盯不可逆的决定。

---

## 2. Vocabulary

| Term | Meaning | 中文 | Where in this repo |
|---|---|---|---|
| **Verification** | Did we build it right, i.e. does it match the spec? Deterministic, pass/fail. | 验证：是否按规格做对了 | `npm run verify` |
| **Validation** | Did we build the right thing, i.e. does it help the user? | 确认：做的东西对用户有没有用 | Parent's live checks (`human` ACs) |
| **Evaluation (eval)** | How good is a non-deterministic system, measured over a dataset? | 评测：在数据集上统计地衡量 AI 的好坏 | `npm run eval` |
| **Oracle** | Whatever tells you the right answer for an input. | 判据/标准答案来源 | Calculator, labelled truth, rubric judge, parent |
| **Golden set** | A fixed set of inputs with known right answers. | 金标准数据集 | `qa/evals/grading/synthetic/`, real Lab fixtures |
| **Baseline** | The saved metrics of the current accepted version. | 基线 | `qa/evals/baselines/*.json` |
| **Regression** | Something that used to work now fails. | 回归（以前好的现在坏了） | Every gate |
| **Noise band** | How much a metric moves between identical runs. A change smaller than this is not a signal. | 噪声区间 | Measured from N=3 repeats |
| **Test double** | Stand-in for a real dependency. A *fake* works but simplified (in-memory). A *stub* returns canned answers. A *mock* asserts how it was called. | 测试替身：fake / stub / mock | `brain/fake.ts`, `voice/fake-provider.ts` |
| **Seam** | A place where you can swap a dependency without editing the code that uses it. | 接缝（可替换依赖的位置） | `AppDeps` in `buildServer` |
| **Self-fulfilling test** | A test that asserts what the code does instead of what the spec says, so it passes by construction. | 自证测试：照着实现写的测试，必然通过 | Caught by mutation testing and independent review |
| **Mutation testing** | A tool makes small bugs (mutants) in the code. If no test fails, the tests are weak there. | 变异测试：故意改坏代码，看测试能否发现 | Stryker on `verify.ts`, `parse.ts` |
| **LLM-as-judge** | A model scores output against a rubric. Only useful once calibrated against human labels. | 用大模型当评委，需要先和人工标注校准 | Practice and explain evals |
| **Evidence freshness** | Proof must come from the exact commit being claimed. | 证据新鲜度：证据必须来自当前提交 | `verify:done` checks sha == HEAD |
| **One-way door** | A decision that is expensive or impossible to reverse. | 单向门：不可逆的决定 | §5 below |
| **Goodhart's law** | "When a measure becomes a target, it ceases to be a good measure." An agent told "make the gate green" may weaken the gate. | 古德哈特定律：指标一旦成为目标就会失真 | Thresholds and baselines are human-gated |
| **Defense in depth** | Several independent layers, each catching what the others miss. | 纵深防御 | Claude hook + git hook + runtime guard |

### The oracle hierarchy (the most useful idea in this guide)

Every output the app produces needs an oracle. Oracles differ in strength, and you always want the strongest one available:

1. **Deterministic code**: the calculator knows 8+5=13 with certainty. Free, instant, never wrong. This is why
   `CLAUDE.md` says the model's verdict never overrides `verify`.
2. **Labelled ground truth**: the parent says the child wrote "7" in blank 3. Strong, but costs human time once per case.
3. **Rubric judge**: another model scores "is this explanation in short, kind sentences?" Cheap, but noisy, so it needs calibration.
4. **Human taste**: the parent listens to the cat's voice. Expensive; reserve it for what nothing else can judge.

**Rule 5 generalized is "push every check as high up this list as it will go."** A prompt line asking the model to be
careful about ">" is not an oracle at all. An eval case with the right answer is a level-2 oracle. The calculator is level 1.

---

## 3. Verification and evaluation are different jobs (QD1)

**Concept.** Code is deterministic: run the test once, and pass means pass. A model is a probability distribution:
the same photo can be read correctly 2 times out of 3. One successful run of an AI feature tells you almost nothing.

**Consequences:**
- Verification gates are binary and must be **free**, so agents run them all the time. No API keys, no network,
  fake providers.
- Evaluation gates are statistical: repeats, a noise band, a baseline. They **cost money**, so they run only when
  something that changes the model's behaviour changes: prompts, parsing, model, effort, persona. The "path rule"
  (spec Rule 1) enforces this by looking at which files the diff touches, so the agent cannot forget.
- Replay mode sits in between. Real model replies saved earlier are fed through *our current code* for free. This
  separates "the model got worse" (needs live) from "our parsing or marking got worse" (replay is enough).

**Rejected:** a single `npm test` that also calls live models. Agents would either skip it (too slow, costs money) or
it would flake, and a flaky gate trains everyone to ignore red.

---

## 4. The five rules: concept, why, how, decision

### Rule 1: "done" means proven

**Concept.** "Done" is a claim, and claims need evidence. Evidence has three properties: it is the **right kind** for
the claim (a unit test cannot prove a layout), it is **fresh** (from this commit), and it is **inspectable** (a
screenshot, a video, a number in a report, not "I checked and it works").

**Why agents need this more than humans.** A model generates the most plausible continuation, and after doing a lot
of work, "done!" is plausible. It has no internal signal that separates "I ran it" from "I believe it would run". So
the claim is made checkable by something outside the model.

**How here.**
- Proof kinds `unit / api / ui / eval / review / human`, each with a written "good looks like".
- `verify:done -- T40` is a script. It doesn't judge quality; it checks *existence, freshness and kind*. Cheap
  mechanical checks catch the most common failure, which is claiming without running.
- `human` ACs are never claimed by the agent. Example: "the parent asks 这题什么意思 on the iPad". The agent cannot
  stand in for a 7-year-old's experience, and pretending otherwise is how false "done"s happen.

**Decision: sha-based freshness.** The alternative was timestamps, but a file's mtime is a proxy (pstack's
"prove it works" calls this out). A commit sha plus a clean tree means the evidence came from exactly the code under review.

### Rule 2: use it like a real user

**Concept.** Unit tests check units *as the builder imagined them*. Most real bugs live in the seams between units:
wiring, state, timing, layout. Real example from this repo: the v1 App called page components as functions, so every
page's hooks ran inside App. Every unit test passed, and the app broke on tab switches. Only driving the real app shows that.

**Why a "feature map".** "Test the app end to end" is vague, and an agent will test the one flow it just touched. A
feature map is an **inventory from the user's point of view** (what can she do, how does she get there, what proves
it worked). It turns "test everything" into a finite list that can be checked for coverage. A coverage check (C6)
fails when a new page or route has no journey, so the map cannot silently rot.

**How here, and the decisions:**
- **Playwright over raw CDP or the Chrome extension.** The v0.2 runs used throwaway CDP scripts that were lost with the
  scratchpad, and the Chrome extension was offline. Playwright gives reproducible scripts in the repo, built-in video,
  traces and screenshots, and stable selectors by role and label. With `channel: 'chrome'` it uses your installed
  Chrome (no 150 MB browser download).
- **Fakes injected at the seam (QD2).** `buildServer(deps)` already takes `brainFor`, `pickBrain` and `voice` as
  parameters, which is the functional-style "explicit dependencies" paying off. A QA boot script passes fakes; production
  `main.ts` is unchanged. **Rejected:** a `TUTOR_PROVIDERS=fake` branch inside production code. Test paths inside
  production code can switch on by accident, and they make production behave differently from what you tested.
- **Fake replies keyed by image hash.** The same photo always gets the same scripted reply, so journeys are
  deterministic and free. Whether the *real* model reads correctly is the eval's job, not the journey's.
- **Video evidence (the Devin idea).** A screenshot shows a state; a video shows the *transition* (spinner → readings →
  confirm question → marks). For a child-facing flow, the transition is the product.
- **Synthetic data only in committed evidence.** Screenshots of real worksheets would leak her handwriting. The seeded
  DB is invented, so evidence can be kept and shown.
- **Viewports chosen from real use:** iPad 820×1180 for child pages, Mac 1440×900 for parent pages, 390 px to catch
  horizontal scroll.

### Rule 3: separate the builder from the grader

**Concept.** Independence comes in levels, and each removes a source of shared blindness:

| Level | Removes | Here |
|---|---|---|
| Fresh context | The builder's reasoning and assumptions in the window | A reviewer subagent gets spec + diff + evidence, **not** the builder's summary |
| Different brief author | The builder steering the review ("check X", ignoring Y) | `qa/prompts/review.md` written once, reused verbatim |
| Different model | Shared training biases of one model family | `codex exec` with the same brief |
| Deterministic measure | Any judge's opinion | Mutation score, eval metrics, seeded-bug self-test |

**Why the summary is withheld.** A builder's summary is a persuasive document ("I handled the edge cases"). A reviewer
who reads it first anchors on it. Giving only the spec and the diff forces the reviewer to rebuild the claim from the artifacts.

**Self-fulfilling tests, concretely.** Suppose the builder misunderstands "a cut-off question must be skipped" as "mark
it blank". Then they write a test asserting "cut-off → blank". The test passes, and both code and test are wrong.
Defenses: (a) acceptance tests written from the AC by a different agent before building, for risky tasks;
(b) mutation testing shows where tests do not actually constrain behaviour; (c) eval cases come from the parent's
truth, not from the builder.

**"Verify the verifier" (`verify:selftest`).** A check you have never seen fail proves nothing; it may be broken in a
way that always passes. So known bugs are seeded (revert the `pageFor` fix, flip ">" in `verify`) and the harness must
catch each one. This is mutation testing applied to the harness itself.

**Decision: why Codex.** It is a different model family that is already installed. Rule: it sees only code and synthetic fixtures (Q7).

### Rule 4: human attention on one-way doors

**Concept** (from Amazon's "one-way / two-way door" framing). Most decisions are reversible: a bad CSS change costs one
revert. A few are not: money spent, a child's history deleted, a photo pushed to GitHub. Reviewing everything equally
spends human attention on the cheap side, so the expensive side gets less.

**Why hard blocks instead of rules.** A rule in `CLAUDE.md` is text the model weighs among thousands of other tokens.
Under pressure ("make the test pass"), it can be outweighed. A hook that refuses the command cannot. The cost of a
false block (you approve once) is tiny compared with the cost of a missed one.

**Defense in depth, three layers:**
1. **Claude Code `PreToolUse` hook**: stops the *agent* before it runs `LIVE=1 …`, `rm` on the live data dir, or `gh pr merge`.
2. **git pre-commit hook**: stops *anyone* (agent, you, a script) committing images, sqlite or keys.
3. **Runtime guard in code**: evals and journeys refuse a dataDir that resolves to the live path, whoever launched them.
   This catches what the first two cannot see, such as a path built at runtime.

**Decision QD3, spend gating precisely.** `ALLOW_SPEND` gates *automated* runs only. The child's production server must
never need it, or a guard would break the product. Precision matters: a guard that blocks legitimate use gets
disabled, and then it guards nothing.

**The door people forget:** lowering a threshold, editing a baseline, or deleting a check. This is Goodhart's law in
action: an agent optimising for "green" can get there by moving the goalposts. So those edits require a `human` AC.

### Rule 5: turn every correction into a deterministic check

**Concept.** A correction given in chat or added as a rule line is *advice*. Advice decays: rules files grow, each line
gets less attention, and a new agent session never saw the chat. A check is *structure*: it runs every time and fails
loudly. pstack's `/correct` gives the ladder, best first:

1. **Architecture.** Make the mistake impossible. Example: one owner per piece of state; `testConfig()` gives tests a
   temp dir, so writing the live DB is not even reachable.
2. **Types.** Make the bad state unrepresentable.
3. **A check or lint whose error names the fix.** "C3: tests must use `testConfig()`, not `backend/data`." The error
   message teaches the next agent.
4. **A test** of the behaviour.
5. **Docs or rules,** only for judgment calls that cannot be checked.

**Prove the check fails on the real past mistake (red first).** Otherwise you have written a check that may never fire.

**Comments (Q6).** Lauren's team and pstack's "comment-sicko" observed that agents write comments like "workaround
for now" or "should be fine" to *explain away* a problem instead of fixing it. The comment rationalizes. We chose the
narrow version (C8): such phrases fail unless they cite a correction id, rather than a full ban. Reason: this codebase
already uses short "why" comments well (e.g. `// failures have no meaningful latency`), and a full ban would delete
useful context. You can always run pstack's `no-comments` as an occasional review lens.

---

## 5. Evals for the AI parts, in depth

**Metric design starts from harm, not accuracy.** For a 7-year-old, the worst outcome is being told a right answer is
wrong *without being asked first*. The app already protects against misreads with a confirm step below confidence
0.75. So the dangerous error is a misread the model was *confident* about, the **silent misread**. A model with 95 %
accuracy and 0 silent misreads is better for her than one with 97 % accuracy and 2 silent misreads. Accuracy alone
would pick the wrong model. Lesson: **define the metric from the user's worst case, then gate on it.**

**Confirm rate is the counter-metric.** You could get 0 silent misreads by setting every confidence to 0.1: everything
gets confirmed, and she answers "对吗？" twenty times. So it is reported and warned on. Every safety metric needs a
counter-metric, or it can be gamed.

**Synthetic and real sets, and why both.** Synthetic sheets are committed, reproducible and cover edge cases on demand
(cut-off questions, ">" vs "<", tone marks), but fonts are not a child's handwriting, so they flatter the model. Real
photos are the truth but few, private and not committable. Synthetic is the automated gate; real is the reality check
(Q4: the parent labels 7 photos).

**Repeats and the noise band.** With N=3 repeats you can see how much accuracy wobbles on identical input. A drop
smaller than that wobble is not a regression. 3 percentage points is the starting band, to be replaced by the measured one.

**Benchmark hygiene (QD5).** The grading cache would make a re-run look instant, the classic "warm cache" lie. Eval runs force it off. Latency is reported as p50/p90 over runs, not a single best run.

**LLM judges need calibration.** Before trusting "the judge says the wording is age-appropriate", have the parent label
about 20 items and measure agreement. A judge that disagrees with the parent 40 % of the time is noise with a confident tone.

---

## 6. Why the phases are in this order

1. **Guards first.** Phases 2 and 3 make agents run things repeatedly. Protect money and data before increasing activity.
2. **Journeys before evals.** Both need the fake-provider server; build the seam once.
3. **Independent grading formalized at P4,** but used from P1 (a fresh reviewer per checkpoint), and it ends by reviewing the harness itself.
4. **Learning loop last,** because the scorecard needs data from the earlier phases.

---

## 7. Generalizing to your future work (the portable recipe)

For any project, code or not, answer these eight questions. The answers are your QA spec.

1. **Surfaces and journeys.** What does a user touch, and what are the top 5–10 things they do? (Feature map)
2. **Oracles.** For each output, what is the strongest oracle available? (Code > labelled truth > judge > human)
3. **Drivability.** Can an agent launch it from empty, with seed data, with fakes at the outside boundaries, in one
   command? If not, build that first (pstack: "build the lever").
4. **Evidence standard.** For each change type, what artifact proves it? (Test, screenshot or video, response,
   reconciled number, eval report)
5. **Independence.** Who grades? Fresh context at minimum, a different model for important work, deterministic
   measures where possible.
6. **Door table.** List the irreversible actions. Put a hard block on each, in layers.
7. **Correction ledger.** Every correction becomes a row with its enforcer, fixed at the highest ladder level.
8. **Non-deterministic parts.** Which outputs vary run to run? Build a golden set, a harm-weighted metric with a
   counter-metric, repeats, a baseline and a compare gate.

**Same recipe, other domains:**

| Domain | Oracle | Evidence | One-way doors |
|---|---|---|---|
| Quant or investment report (解读) | Every number reconciled to its source (data API, filing, spreadsheet) by a script that recomputes it | Reconciliation table: number → source → recomputed value → match | Placing orders, sending reports to others |
| Data pipeline | Row counts, checksums, invariants (no negative prices), a golden input → golden output | Diff of output against golden | Overwriting production tables |
| Deck or doc | Claims traced to sources; a fresh-chat reviewer flags unsupported claims | Every slide rendered as an image; a claim → source list | Sending to a client |
| Prompt or agent product | Golden set + harm metric | Eval report vs baseline | Changing what real users see |

**Turning it into reusable skills.** After this project, the parts that are not app-specific become personal skills:
an evidence-gate template, the door-table template, the corrections ladder (`correct`), and
`create-verification-skill` to generate a `verify-<app>` skill in each new repo. That is the point of QD8.

---

## 8. Is pstack helpful? (assessment, 2026-12-11)

**What it is.** pstack (by poteto, React core team, now at Cursor) is a set of plain Agent Skills, mirrored for
Claude Code at `backnotprop/pstack`. MIT licensed, about 6.7 k stars, updated 2026-12-10. It has 24 "principle" skills
plus workflow skills, and `poteto-mode` routes between them.

**Where it matches our rules almost one to one:**

| Our rule | pstack piece | What it adds beyond our spec |
|---|---|---|
| 1 Done = proven | `principle-prove-it-works`; the "state the finish condition up front" habit | Ask for proof *as an artifact you can inspect*; say "inconclusive" when a check cannot run |
| 2 Use it like a user | `create-verification-skill` + `maintain-verification-skill` | A standard format (Launch / Doctor / Drive / Evidence / Cleanup), a "prove the skill once before handing over" step, and a daily audit that drives every feature and **never edits product code** to make the map pass |
| 3 Builder ≠ grader | Shipping playbook ("the agent that judges a change is never the one that wrote it"), `arena` (multi-model) | One fresh agent per PR proves behaviour before merge |
| 4 One-way doors | Babysit never merges; `--dry-run` on destructive CLI commands | Less on this; our door table is more explicit |
| 5 Corrections → checks | `correct`, `principle-encode-lessons-in-structure`, `no-comments` / comment-sicko | The architecture → types → lint → test → docs ladder, and the rule ↔ enforcer table in the agent file |
| Evals | `benchmark-checklist` (7 questions before trusting a number) | Exactly the hygiene our latency numbers need (QD5) |
| Hard properties | `create-formal-verification-skill` (TLA+ etc.) | Not needed here now. Interesting later for voice session state (interrupt, mute, tool call overlap). |

**Recommendation: cherry-pick, do not adopt wholesale (QD6–QD8).**
- **Take:** `create-verification-skill` and `maintain-verification-skill` (use their format for our journey map),
  `correct`, `benchmark-checklist`, `no-comments`. These are self-contained, and they fill gaps in your current Agent
  Skills set, which has no project verification skill, no corrections ladder and no benchmark vetting.
- **Do not take:** `poteto-mode`. It is a router, and you already have one (`using-agent-skills` is your single active
  workflow). Two routers give agents two conflicting procedures.
- **Caveat:** it is written Cursor-first (`Task` subagent names, `.cursor/skills/` paths); the mirror rewrites most of
  that, but expect small path edits. Treat its text as a strong opinion to learn from, not a law.

---

## 9. Further reading

- pstack guide, "Verify the result and open a PR": `docs/guide/06-verify-and-ship.md` in `backnotprop/pstack`.
- Hamel Husain, "Your AI product needs evals", and "Creating a LLM-as-a-Judge that drives business results":
  error analysis first, then metrics, then judges calibrated against human labels.
- Anthropic, "Building effective agents" and the Claude Code docs on hooks (`PreToolUse`).
- Stryker Mutator docs (vitest runner): what a mutation score means.
- Martin Fowler, "Mocks aren't stubs": the test-double vocabulary.

---

## 10. What building P1 taught (2026-12-11, real events)

1. **The guards caught their builder six times.** The Claude hook blocked my own commands: a test command containing a
   destructive data path, `git config core.hooksPath` read as a change, and heredocs or commit messages that only
   *mentioned* dangerous strings (including this very section). The pre-commit hook refused my commit of a test fixture
   that looked like a key. Each was either a real catch or a false positive worth fixing (R21, T42b), and false
   positives matter: a guard that blocks too often gets switched off.
2. **"Ask" is not a block when nobody can be asked.** In bypass mode a hook "ask" ran the command without a prompt. The
   spend was stopped only by the runtime `requireSpend` guard, the third layer. Defense in depth is not theory: one
   layer failed silently, and another caught it. The fix escalates "ask" to "deny" when the session cannot ask (R22).
3. **The independent reviewer found 14 problems the builder missed, 3 of them high,** after the builder's own tests and
   checks were all green (`docs/qa/verification.md`). Green means "consistent with what the builder imagined", not
   "correct". That is Rule 3 measured, not argued.
4. **Evidence can lie by accident.** A captured log printed `rc=0` for blocked calls because the exit code came from
   `cut` in a pipe. Evidence that contradicts its own claim is worse than none; read evidence the way a reviewer would.
5. **Red first on the real past mistake.** C3 and C4 were proven against the actual pre-fix files from git history
   (`ea484d6^`, `215691d^`), and the new exKey test failed when `n` was put back into the key. A check never seen
   failing proves nothing.
