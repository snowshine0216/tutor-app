# Spec: agent verification and evaluation for 喵老师 (QA harness)

Status: **approved 2026-12-11** (Q1–Q7 = recommendations). §10 adds decisions; QD6–QD8 accepted 2026-12-11 with `tasks/plan-qa.md`. Branch `snowshine0216/agent-verification` from `main` 049eacd.

Goal in one line: an agent working in this repo can **prove** its own work is done, the proof is checked by something
other than the agent, and the parent only looks at the few things that cannot be undone.

## 0. Two different questions

| | Verification | Evaluation |
|---|---|---|
| Question | Did the agent build what the spec says? | How good is the AI behaviour, and did it get worse? |
| Nature | Deterministic, pass/fail, per change | Statistical, over a dataset, against a baseline |
| Why it differs | Code is a contract: same input → same output, one run proves it | Models vary run to run and shift when a prompt, model or effort changes; one good run proves nothing |
| In this app | `verify.ts`, routes, cost math, settings, UI flows, voice relay, tools | Reading handwriting, marks (reading + calculator), explanations, practice questions, persona tone |
| Tools | Tests, end-to-end journeys, repo checks, evidence gate | Golden sets, harm-weighted metrics, repeats, baselines, independent judges |

A third question, **how good is the coding agent itself**, falls out of the ledgers below (Q5).

## 1. Baseline today

Exists: 658 unit tests (shared 176, backend 339, web 143), `npm run typecheck`, `npm run build`; the Lab with
`scoreRun` / `aggregate` and 1 ground-truth fixture; a fake brain (`backend/src/brain/fake.ts`, tests only) and a fake
Seeduplex server; hand-written verification docs per release; one independent-agent review per release.

| Gap | Evidence |
|---|---|
| G1 "Done" is prose. Nothing checks that each AC has fresh, fitting evidence. | `docs/v0.2-verification.md` is hand-written |
| G2 End-to-end runs are not reproducible. The CDP scripts lived in a scratchpad and are gone, and the server cannot boot with fake providers. | HANDOFF "Browser run" notes |
| G3 AI quality was measured once by hand: 1 fixture, 7 unlabelled real photos, no baseline, no regression gate. | v0.2 R1 table |
| G4 The grader is the same model family as the builder, and the builder writes the reviewer's brief. | v0.2 review section |
| G5 One-way doors (spend, live child data, photos in git, merge) are guarded by `CLAUDE.md` prose only. | — |
| G6 About 15 parent corrections live in HANDOFF prose. Some became tests, and nobody tracks which. | HANDOFF D12–D26 |

## 2. Design, one section per rule

### Rule 1: "done" means proven → evidence gate

**Why.** An agent's "done" is a claim from the party most likely to be wrong about it. A model reports how confident it
is, not whether the work is correct. So "done" becomes a computed fact: evidence exists, comes from the current commit,
and is the right kind for the AC.

**How.**
- Every AC in a task list gets a **proof kind**, and each kind has a written "what good looks like":

  | Kind | Good looks like |
  |---|---|
  | `unit` | A named test that fails on the old code and passes now |
  | `api` | A recorded request and response from a running server (fake providers) |
  | `ui` | Journey screenshots at iPad 820×1180 for each state the AC names, plus zero console errors |
  | `eval` | An eval report that meets the thresholds in §3 against the committed baseline |
  | `review` | Findings from an independent reviewer (Rule 3), each one resolved or rejected with a reason |
  | `human` | Owned by the parent and never claimed by the agent. Listed under "still for the parent". |

- `qa/evidence/<task>.yaml` maps each AC id to its evidence refs.
- `npm run verify:done -- <task>` checks that every AC has evidence of its kind, every referenced artifact exists, the
  run report's commit equals `HEAD` with a clean tree (**freshness**), and every gate in the report is green. It prints
  a table for the verification doc.
- **Path rule.** If the diff touches `brain/prompts.ts`, `brain/parse.ts`, `brain/effort.ts`, `brain/defaults.ts`,
  `voice/persona.ts` or `CONFIRM_BELOW`, at least one AC must carry `eval` evidence. The checker reads the diff, so the
  rule cannot be skipped.

### Rule 2: use it like a real user → feature map + journeys

**Why.** Unit tests check parts as the builder imagined them, and bugs live between the parts. The v1 bug where `App`
called pages as functions, so every hook ran inside `App`, passed every unit test. Only driving the real app catches
wiring, layout, state kept across tabs, and timing.

**How.**
- The [verification skill](../.claude/skills/verify-tutor/features/README.md) maintains the journey inventory (QD6).
  `npm run feature-map` exports `qa/feature-map.yaml` with the steps, observable result, covering spec and cited AC IDs.
  - J1 Child checks a math sheet: /check → photo → readings → a low-confidence item asks "我看到你写的是 …，对吗？" → confirm → marks → 听讲解.
  - J2 Child corrects a reading → the mark changes, and the old explanation is dropped.
  - J3 Practice from the last mistakes → 6 questions, easy to hard → answer → print (2-page A4 PDF).
  - J4 Talk: injected mic (q1.wav) → fake voice → `check_homework` → photo → marks on screen and in captions.
  - J5 Talk help questions (怎么读 / 怎么写) → explanation or strokes, no attempt saved.
  - J6 语文 check: 怎么拼, 怎么写.
  - J7 Parent switches the grading model in 设置 → the next grade uses it (trace shows the model).
  - J8 Lab: run a fixture → accuracy shown.
  - J9 费用 / 调用记录 / 学习情况: filters, paging, filter state in the URL, empty states.
  - J10 Lab scores each step of a word problem separately.
  - J11 拍照读题 introduces keywords before sentence meaning and carries a saved word into practice via 知识库.
  - J12 学习情况 filters 移多补少 variants and generates practice from selected mistakes.
  - J13 检查作业 accepts valid expressions and checks individual matching lines.
- **Coverage check.** Every nav tab (`web/src/nav.ts`) and every `/api` and `/ws` route must appear in the feature map,
  so a new page or route without a journey fails the gate.
- **Harness.** Playwright (`@playwright/test`, `channel: 'chrome'` uses the installed Chrome, no browser download) drives
  the real built app. The server boots with `TUTOR_PROVIDERS=fake`: scripted brain replies keyed by image hash from
  `qa/fixtures/replies/`, the existing fake Seeduplex server, and a seeded **synthetic** DB in a temp dir. The mic
  injection from HANDOFF (override `getUserMedia`) becomes a shared fixture.
- **Output per run.** A screenshot per step, a video per journey (like Devin's video evidence), a Playwright trace, and
  the console log, in `qa/runs/<time>-<sha>/` (git-ignored) with `report.json` and `report.md`.
- **Viewports.** iPad 820×1180 (child pages), Mac 1440×900 (parent pages), phone 390 for a no-horizontal-scroll check.
- **Live mode** (`--live`, costs money, ask first) runs the same journeys against real providers, as a release smoke test only.

### Evaluation: the AI brain

**Why.** A unit test with a fake reply cannot tell you whether Qwen reads her "7" as "1". That needs a dataset with
ground truth, metrics weighted by harm to the child, repeats to see the noise, and a baseline to compare against.

**How.**
- **Golden sets.**
  - Synthetic (committed): `qa/evals/grading/synthetic/`, built by a committed generator. Math blanks, ○ with >/</=,
    two-step word problems, cut-off questions, pinyin with tone marks, characters. Rendered in several handwriting-like
    fonts with rotation and noise. Each case has a `truth.json` with readings per blank, expected marks, and
    `skipped` questions.
  - Real (never in git): the 7 photos in 调用记录 plus future ones. The parent labels them in 识别测试 (the existing
    fixture flow), and they stay in `backend/data/lab`.
  - Every eval-type correction becomes a case. Example: DeepSeek read ">" as "<" at confidence 0.85.
- **Metrics** (per model × effort, N repeats):

  | Metric | Why it matters | Gate |
  |---|---|---|
  | **Silent misread rate**: a wrong reading with confidence ≥ `CONFIRM_BELOW` (0.75), so no confirm step | She is told a right answer is wrong. The worst outcome. | Must not rise above the baseline. Target 0. |
  | Reading accuracy per blank | Core quality | Drop > 3 percentage points fails; a live run widens it by the baseline's noise band ÷ √repeats, a replay never (parent 2026-12-12, P3 review) |
  | Confirm rate | Too many "对吗？" prompts annoy a 7-year-old | Reported, with a soft warning |
  | Invented or missed items, cut-off question guessed | D15: never guess | A guessed cut-off question fails |
  | Run-to-run agreement | Stability | Reported |
  | Latency p50/p90, cost per sheet | Parent's targets | Reported against the targets |

- **Practice eval** over K generated sets per skill. Deterministic checks: 6 questions, levels never go down, every
  answer equals the calculator's, numbers within the Grade 1 range, skill matches, no duplicates, tip examples
  calculator-checked. A **rubric judge** from a different model family scores age-appropriate wording and clarity. The
  judge is calibrated against about 20 parent labels, and its agreement with the parent is reported.
- **Explain eval** (rubric judge plus code): short Chinese sentences, step by step rather than the answer at once, and
  every number in it checked by the calculator.
- **Modes.** `replay` is free: stored replies (synthetic fixtures and Lab runs) are re-scored through the current
  parse/verify code, which catches regressions in our own code over real model output. `live` costs money, has a
  `--budget` cap, and asks first.
- **Baselines** are committed in `qa/evals/baselines/<suite>-<model>-<effort>.json`. `npm run eval:compare` fails on any
  gate above.

### Rule 3: separate the builder from the grader

**Why.** A grader in the same context shares the builder's blind spots. Tests the builder writes encode the builder's
misunderstanding: they assert what the code does, not what the spec says, so they pass by construction. Independence
has levels: a fresh context, then a different brief author, then a different model, then a deterministic measure.

**How.**
1. **Fresh-context reviewer.** A subagent gets only the spec ACs, the diff and the evidence report, never the builder's
   summary. The brief lives in `qa/prompts/review.md`, written once and not per task. It must answer: "which tests
   would still pass with a wrong implementation?"
2. **Cross-model.** `npm run review:codex -- origin/main` runs `codex exec` with the same brief and writes
   `qa/reviews/<branch>-codex.md`. Codex sees the diff only: code and synthetic fixtures, never child data or `.env`.
3. **Grade the tests themselves.** Mutation testing (Stryker) on `shared/src/verify.ts` and `brain/parse.ts`: a mutant
   that survives marks a test that does not really check anything. Gate: mutation score ≥ 85 % on `verify.ts`.
4. **Acceptance tests first** for high-risk tasks (prompts, `verify`, voice tools). A separate agent writes the
   acceptance tests from the ACs before the builder starts. The builder may not edit them without flagging it in review.
5. **Eval judges** come from a different model family than the generator, and their agreement with the parent's labels
   is measured. A judge gates only with ≥ 20 labelled cells, ≥ 80 % agreement, Cohen's kappa ≥ 0.4 and at least half
   of the parent's "no" cells caught (parent 2026-12-12, R31: raw agreement passed a judge that caught none).
6. **Verify the verifier.** The harness ships with seeded known bugs (revert the `pageFor` fix, flip ">" in `verify`,
   double the explain call). `npm run verify:selftest` must see each one caught.

### Rule 4: human attention on one-way doors

**Why.** The parent's attention is the scarcest resource. Spending it on reviewing CSS wastes it, while irreversible
actions need it. So: classify every action, let automated checks handle the reversible ones, and hard-block the
irreversible ones, so a fast agent cannot walk through them by accident. A rule an agent can read past is not a block.

| One-way door | Why it can't be undone | Control |
|---|---|---|
| Spending money (live brain, voice, eval, Lab) | The money is gone | Real providers need `ALLOW_SPEND=1`. Eval and live journeys print a cost estimate and refuse to go over `--budget` (default ¥5). A Claude Code hook asks before `LIVE=1` or `--live`. |
| Writing or deleting live child data (`~/Documents/Repository/tutor-app/backend/data`) | Her learning history | Tests, journeys and evals refuse a dataDir that resolves to the live path. Back up before any migration. A Claude hook denies `rm`, `DELETE` and `UPDATE` aimed at that path. |
| Child photos or handwriting in git, or sent to a non-provider service | Privacy, and permanent once pushed | Pre-commit rejects images and `*.sqlite` outside `qa/evals/grading/synthetic/`. The Codex review sends the diff only. |
| Secrets | A leaked key | Pre-commit scans for key patterns, on top of `.gitignore` |
| Merge to `main`, tag, restart the family server | She uses it daily | The parent's explicit go-ahead (existing rule) |
| Changing what she hears or how she is marked (persona, marking rules, `CONFIRM_BELOW`) | Trust and harm | The eval gate, plus the parent listens to a sample before merge |
| **Lowering a threshold or deleting a check to make a gate pass** | It silently removes the safety net | Diff check: any change to `qa/evals/baselines/`, gate thresholds or `qa/corrections.yaml` rows needs a `human` AC |

Two-way doors are automated only: UI layout, refactors, parent pages, tests, docs, branch pushes, local commits.
Mechanism: `.githooks/pre-commit` (via `core.hooksPath`) and a Claude Code `PreToolUse` hook calling
`qa/hooks/guard.ts`, a pure classifier with tests.

### Rule 5: turn every correction into a deterministic check

**Why.** A line in a prompt or rules file is a suggestion the model weighs against everything else in its context, and
those files grow until each line is diluted. A failing check is a fact it cannot argue with, and checks scale.
Comments are a related trap: agents use them to explain a workaround away instead of fixing the cause.

**How.**
- `qa/corrections.yaml` has one row per correction: id, date, what went wrong, and the check id (test name, repo check,
  eval case or hook rule). It is seeded from history: pages called as functions (D13), tests writing into
  `backend/data`, cumulative transcript deltas, 1-based explain ids, a second paid explain call, ">" misread as "<",
  practice answer ≠ calculator (D14), the `suspect` guard (D12), guessing cut-off questions (D15), `isHelpQuestion` too
  wide, pinyin `jv`/`ju`, a cached re-check counted as a sheet, stale explanations after a correction, and others.
- `npm run verify:checks`: repo checks written as pure functions over file contents, with no dependencies, each with its
  own test.
  - C1 `process.env` only in `backend/src/config.ts`.
  - C2 Nothing key-like or `*_API_KEY` in `web/`.
  - C3 Tests never open a path under `backend/data` (use `testConfig()`).
  - C4 Pages are rendered as components, never called as functions.
  - C5 Every `corrections.yaml` row's check exists and runs in `npm run verify`.
  - C6 The feature map covers every nav tab and route.
  - C7 No `.only` or `.skip` in tests.
  - C8 New comments containing "for now", "workaround", "temporary", "hack" or "should be fine" fail unless they cite a
    correction id. A narrow version of a comment ban (Q6).
- **Process.** When the parent corrects something, the fix adds a row and a check, and the check is shown **failing on
  the pre-fix code** (red first) in the evidence.

## 3. Commands

```
npm run verify                     # typecheck + test + build + verify:checks + verify:e2e (fake, free) → qa/runs/<ts>-<sha>/report.{json,md}
npm run verify:checks              # repo checks C1–C8
npm run verify:e2e [-- --journey J1 --headed]
npm run verify:done -- T40         # evidence gate for one task
npm run verify:selftest            # seeded bugs must be caught
npm run eval -- grading --mode replay                                      # free
npm run eval -- grading --mode live --models qwen,deepseek --effort low --repeats 3 --budget 5   # costs money: ask first
npm run eval -- practice --mode live --skills all --sets 3 --budget 2      # costs money: ask first
npm run eval:compare -- qa/runs/<run>/eval.json
npm run review:codex -- origin/main
npm run test:mutation -w @tutor/shared
```

## 4. Project structure

```
qa/                         # new workspace @tutor/qa (TypeScript, tsx; imports backend and shared)
  README.md                 # proof kinds and "what good looks like", how to run, how to add a check
  feature-map.yaml          # generated from the verification skill, specs and cited ACs
  corrections.yaml          # correction → check id
  checks/                   # C1–C8, pure functions + tests, runner
  evidence/<task>.yaml      # AC → evidence refs (committed)
  e2e/                      # Playwright config, journeys, fixtures (server boot, seed DB, mic injection)
  fixtures/replies/         # scripted brain replies for the synthetic sheets (committed)
  evals/grading/synthetic/  # generator + generated cases + truth (committed, synthetic only)
  evals/practice/           # deterministic checks + judge rubric
  evals/baselines/          # committed baseline metrics
  hooks/guard.ts            # one-way-door classifier (git + Claude hooks)
  prompts/review.md         # independent reviewer brief
  reviews/                  # review outputs (committed, code only)
  runs/                     # git-ignored: screenshots, videos, traces, reports
backend/src/brain/fake-mode.ts  # TUTOR_PROVIDERS=fake wiring (the only backend change besides guards)
.githooks/pre-commit
docs/qa/playbook.md         # project-agnostic write-up for future work (phase 5)
```

## 5. Phases (each ends with its own evidence, and the harness checks itself)

| Phase | Rules | Deliverable | Spend |
|---|---|---|---|
| P1 Gates and guards | 1, 4, 5 | `npm run verify` + report, `verify:checks` C1–C8, `corrections.yaml` seeded and mapped, `verify:done`, pre-commit and Claude guard hooks | 0 |
| P2 Real-user journeys | 2 | Fake-provider server mode, synthetic seed DB, Playwright, feature map, J1–J9 with screenshots and video, coverage check | 0 |
| P3 Evals | eval | Synthetic generator and cases, `eval` replay/live, metrics, baselines (one-time ≈ ¥2), `eval:compare`, practice checks, judge plus calibration | ≈ ¥2 once (Q3) |
| P4 Independent grading | 3 | Reviewer brief, `review:codex`, Stryker on `verify.ts`/`parse.ts`, acceptance-test-first protocol, `verify:selftest`; then run them all on P1–P3 (dogfood) | 0 |
| P5 Learning loop | all | `docs/qa/playbook.md` (portable), agent scorecard (Q5), retrospective | 0 |

Order: guards come first because P2 and P3 have agents run things repeatedly. Journeys come before evals because both
use the fake-provider server mode. P4 formalizes the grading that every phase already uses informally.

## 6. Testing strategy for the harness itself

Checks, the guard classifier, the evidence gate and eval metrics are pure functions with unit tests (TDD). Journeys are
the integration layer. `verify:selftest` is the end-to-end proof that the harness catches known bugs.

## 7. Boundaries

- **Always:** synthetic data in committed fixtures. A temp dataDir for every automated run. Evidence from the current
  commit. Run `npm run verify` before claiming a task done.
- **Ask first:** new dev dependencies (`@playwright/test`, Stryker, `yaml`), committed `.claude/settings.json` hooks,
  any live or spend run, labelling real photos.
- **Never:** commit child photos or the DB. Send child data to Codex or any judge outside the two grading providers.
  Lower a threshold, edit a baseline or delete a check to turn a gate green without a parent-approved `human` AC.

## 8. Success criteria

- S1 `npm run verify` on a clean checkout, with no API keys and no provider network, finishes in < 5 min, exits 0, and
  the report holds screenshots and video for J1–J9.
- S2 `verify:selftest`: each seeded bug makes `verify` exit non-zero, with the right check named.
- S3 `verify:done` rejects missing, stale (different commit) and wrong-kind evidence, each shown by a test.
- S4 Every `corrections.yaml` row maps to a check that runs in `verify`. New checks are shown red on the pre-fix code.
- S5 Committed baselines for Qwen low and DeepSeek low on the synthetic set (N=3), plus the real set if labelled.
  `eval:compare` fails on a doctored replay with one extra silent misread.
- S6 Guards block a live run without `ALLOW_SPEND`, a test pointed at the live dataDir, a committed `.jpg`, and a
  baseline edit without a `human` AC, each shown by a test.
- S7 The fresh-context and Codex reviews have run on this branch, with findings logged and resolved. Mutation score
  ≥ 85 % on `verify.ts`.
- S8 `docs/qa/playbook.md` explains each rule with why, how, and the file in this repo that implements it.

## 9. Open questions — answered 2026-12-11: all recommendations accepted ("agree")

- **Q1 Dev dependencies:** `@playwright/test` (uses the installed Chrome, no download), `@stryker-mutator/core` +
  vitest runner, `yaml`. Recommend yes.
- **Q2 Hooks:** git pre-commit **and** a committed Claude Code `PreToolUse` hook. The hook only intercepts clear
  one-way-door commands (live spend, live data path, `gh pr merge`). Recommend both.
- **Q3 Spend:** a one-time baseline of ≈ ¥2 (about 10 synthetic sheets × 2 models × 3 repeats, Qwen ≈ ¥0.01 per call,
  DeepSeek ≈ $0.002), a per-run cap of ¥5, and live evals only when prompts, models or effort change. OK?
- **Q4 Real photos:** will you label ground truth for the 7 saved photos in 识别测试 (≈ 15 min)? Synthetic fonts are not
  a 7-year-old's handwriting, so the synthetic set can flatter the model. Synthetic is the automated gate; the real set
  is the truth. Recommend yes.
- **Q5 "Agent evaluation":** (a) evaluate the tutor's AI, (b) evaluate the coding agent, or both? Recommend both, with
  (a) primary and (b) a light scorecard per task: gate green on first try, reviewer findings count, escapes (bugs you
  found after "done").
- **Q6 Comments:** a full ban, or the narrow C8 check? Recommend C8.
- **Q7 Codex** sees diffs of this private repo (code and synthetic fixtures only). OK?

## 10. Decisions (QD = QA decision; the reasoning is in `docs/qa/concepts.md`)

| # | Decision | Status |
|---|---|---|
| QD1 | Verification and evaluation are separate harnesses with separate gates: `npm run verify` is free and deterministic; `npm run eval` is statistical and may cost money. | accepted |
| QD2 | Fake providers are injected through `AppDeps` (`brainFor`, `pickBrain`, `voice`) by a QA-owned boot script `qa/e2e/server.ts`. `backend/src/main.ts` and every production path stay untouched; mocks only at a boundary that already isolates the outside system. | accepted |
| QD3 | `ALLOW_SPEND=1` gates **automated** spend only (`test:live`, `eval --mode live`, live journeys). The production server the child uses never needs it. | accepted |
| QD4 | Real-photo eval cases are read in place from `backend/data/lab` (read-only open); they never move. | accepted |
| QD5 | Eval latency is vetted with the benchmark checklist questions; grading cache (`cacheGrading`) is forced off in eval runs. | accepted |
| QD6 | **pstack format for the journey map:** the feature map becomes a project verification skill `.claude/skills/verify-tutor/` (SKILL.md with Launch / Doctor / Drive / Evidence / Cleanup / Helpers, and `features/<id>.md` with the four H2s), replacing `qa/feature-map.yaml`. Check C6 parses `features/README.md`. | accepted 2026-12-11 |
| QD7 | **pstack `/correct` ladder for corrections:** each correction is fixed at the highest level that works (architecture → types → check whose error names the fix → test → docs). The rule ↔ enforcer table lives in `CLAUDE.md` (agents read it every session) instead of `qa/corrections.yaml`; C5 parses that table. | accepted 2026-12-11 |
| QD8 | **Cherry-pick, do not adopt, pstack:** copy `create-verification-skill`, `maintain-verification-skill`, `correct`, `benchmark-checklist`, `no-comments` (+ its comment-sicko prompt) into `~/.agents/skills/` with a source note (MIT). Do not install `poteto-mode` (a second router next to `using-agent-skills`). | accepted 2026-12-11 |
| QD9 | **Harness edits are reviewed, not blocked (T42b, review #6).** The commit door (S4) stays narrow: baselines, gate thresholds, deleted checks, deleted ledger rows, added `qa-allow(Cn):` markers need the parent's commit. Any other change to `qa/src/`, `qa/hooks/`, `.githooks/`, `.claude/settings.json` makes `verify:done` require a `human` AC, so the parent sees it in the PR. Blocking every harness edit would stop the agent from building the harness at all. | agent, within §6; revisit at the P1 PR |
| QD10 | **Low-risk PRs merge without the parent (T42c).** `npm run merge:safe -- <pr>` squash-merges only when: PR open into `main`, not a draft, MERGEABLE + CLEAN, checks green; local HEAD = PR head, clean tree, `verify` passed on it; every task named in the commits PROVEN with no human AC; no harness, baseline, prompt/persona/parse/effort/defaults, calculator, store or package file; ≤ 400 changed lines and < 100 files. A bare `gh pr merge` (or the REST merge call) still asks (G6). Deploy stays manual. Why: a merge is revertible and reaches the child only after the parent pulls and restarts. | accepted 2026-12-11 ("agree") |
| QD11 | **A human AC is closed by a sign-off line (T42d).** The agent writes `parent: YYYY-MM-DD <what the parent saw>` under the AC only after the parent says so in the session; verify:done then lists it as signed off. merge:safe ignores sign-offs: a task with any human AC still waits for the parent. Why: the sign-off is typed by the agent, so it records the parent's word but cannot stand as proof. | agent decision 2026-12-11; revisit at the P1 PR |
| QD12 | **Dependency manifests are no task's own files (T55a).** A change to `package.json` / `package-lock.json` (any workspace) does not stale an earlier task's log. Why: every task touching dependencies staled every earlier log (all P1 logs after T44), while `npm run verify` already re-runs everything against the new dependencies. | accepted 2026-12-11 ("agree") |
| QD13 | **A task's diff is its own commits (T55a).** The commits whose message names the task, plus unnamed commits right after one of them (a forgotten id still counts, review #5). A commit naming only other tasks ends the run, so a finished task never inherits later work (T45 was flagged for T55a's harness change). `since:` still means "from there to HEAD". merge:safe still checks every changed file by path. | agent decision 2026-12-11; revisit at the P1 PR |
| QD14 | **Journeys, fixtures and the verification skill are harness (T48b, P2 review #4).** Since T48 `npm run verify` runs the journeys, so `qa/e2e/`, `qa/fixtures/` and `.claude/skills/verify-tutor/` join the harness list: a task that changes them needs a human AC, and `merge:safe` leaves such a PR to the parent. | accepted 2026-12-11 ("agree") |
| QD15 | **A commit names its tasks only right after `type(scope): ` (T48b, P2 review #8).** `feat(qa): T50 …` or `docs(qa): T43 T44 logs …` name tasks; a passing mention elsewhere ("same bug as T18", "after T47") names none and does not end a task's window (QD13). Used by `verify:done` and `merge:safe`. | accepted 2026-12-11 ("agree") |
| QD16 | **Synthetic media must be regenerated byte for byte (T48b, P2 review #9).** When a media file in a synthetic folder is staged, the pre-commit hook runs that folder's generator (a fixed map in `qa/src/guard.ts`, not the MANIFEST's own `generator` field) into a temp folder and refuses the file unless the bytes match. A MANIFEST entry alone no longer vouches for a file. | accepted 2026-12-11 ("agree") |
