# Tasks: QA harness (spec `docs/SPEC-qa.md`, plan `tasks/plan-qa.md`)

Every task: TDD (red → green → refactor); evidence file `qa/evidence/T<n>.yaml` from T42 on; `npm run verify` green
before ticking. Proof kinds per AC: `unit` / `api` / `ui` / `eval` / `review` / `human`.

## P1 — Gates and guards (Rules 1, 4, 5)
- [x] **T38 `qa` workspace + `npm run verify` report** (M)
  - Workspace `@tutor/qa`; `verify` runs typecheck → test → build → checks (e2e added in T48), writes
    `qa/runs/<ts>-<sha>/report.{json,md}` (sha, dirty flag, step status, duration); `qa/runs/` git-ignored.
  - Accept: report builder is pure and unit-tested; a failing step → exit 1 and the report names it (unit); a real run report exists (api).
  - Files: `package.json`, `qa/package.json`, `qa/src/report.ts(+test)`, `qa/src/verify.ts`, `.gitignore`, `qa/README.md`.
- [x] **T39 Repo checks runner + C1 C2 C3 C7** (M)
  - Pure check functions over file contents with a runner `npm run verify:checks`; each error names the fix.
  - Accept: each check has a should-fail and should-pass test; C3 shown failing on a pre-`testConfig()` snippet (unit).
  - Files: `qa/src/checks/{index,env,keys,datadir,focus}.ts(+tests)`.
- [x] **T40 Corrections table + C4 C5 C8** (M)
  - Seed about 15 rows from HANDOFF and verification docs, each with its ladder level and enforcer; add C4 (pages as components), C5 (every row's enforcer exists and runs), C8 (rationalizing comments).
  - Accept: C5 fails when a row's enforcer is missing (unit); every seeded row resolves (api: checks run output); C4 shown failing on the pre-`pageFor` App code (unit).
  - Files: `CLAUDE.md` (table, QD7) or `qa/corrections.yaml`, `qa/src/checks/{corrections,pages,comments}.ts(+tests)`.
- [x] **T41 One-way-door guards** (M)
  - `qa/src/guard.ts` pure classifier: live spend, live data path, staged images / sqlite / keys, `gh pr merge`, baseline or threshold edits. Wired into `.githooks/pre-commit` (+ `npm run setup:hooks` setting `core.hooksPath`) and a `.claude/settings.json` `PreToolUse` hook. Runtime: `assertNotLiveDataDir`, `requireSpend()` in `test:live` and later eval/live journeys.
  - Accept: should-block and should-pass table tests for every rule (unit); a staged `.jpg` is refused by the real hook (api); the production server starts without `ALLOW_SPEND` (unit).
  - Files: `qa/src/guard.ts(+test)`, `qa/hooks/{pre-commit,claude-pretool}.ts`, `.githooks/pre-commit`, `.claude/settings.json`, `backend/src/guards.ts(+test)`, `backend/scripts/live-smoke.ts`.
- [x] **T42 Evidence gate `verify:done`** (M)
  - Parse `qa/evidence/<task>.yaml`; check kind, artifact existence, freshness (report sha == HEAD, clean tree), green gates, path rule (eval evidence when brain or persona paths changed); list `human` ACs separately.
  - Accept: rejects missing, stale and wrong-kind evidence and the path-rule case, one test each (unit); T38–T42 evidence files pass (api).
  - Files: `qa/src/evidence.ts(+test)`, `qa/src/done.ts`, `qa/evidence/T38..T42.yaml`.
- [x] **T42b P1 hardening from the review** (M) — see `docs/qa/verification.md`
  - Test refs must match a test that ran and passed in the same verify run (vitest JSON); logs carry the HEAD sha; path rule on the diff (+ `CONFIRM_BELOW`); goalposts door covers `qa/src/**`, hooks, settings and added `qa-allow(`; per-segment command classification; refspec and quote variants; C7/C1/C3 forms; `ALLOW_SPEND` refused from `.env`.
  - Accept: one test per finding, red first (unit); P1 evidence still PROVEN (api).
- [x] **T42c Low-risk auto-merge** (S) — QD10, parent "agree" 2026-12-11
  - `npm run merge:safe -- <pr> [--dry-run]`: pure `judgeMerge` (PR state, proof on the PR head, tasks PROVEN with no human AC, no one-way-door files, ≤ 400 lines); G6 also asks on the REST merge call.
  - Accept: every refusal reason unit-tested (unit); a dry run against a real PR prints its reasons (api); parent reviews (human).
  - Files: `qa/src/{merge,merge-safe,task-verdict}.ts`, `qa/src/merge.test.ts`, `qa/src/commands.ts`.
- [x] **T42d Parent sign-off for human ACs** (XS) — QD11; after "AC4 seen" and "harness reviewed" 2026-12-11
  - The gate had no way to record that a human AC was done. Now a human AC may carry `parent: YYYY-MM-DD <what the parent saw>`;
    verify:done lists it under "Signed off by the parent" instead of "Still for the parent". A malformed sign-off is a problem.
  - merge:safe still refuses any task with a human AC, signed or not: the agent writes the sign-off, so it is the parent's word, not proof.
  - Evidence: qa/evidence/T42d.yaml.
- [x] **T55a Manifests are no task's own files** (XS): QD12, parent "agree" 2026-12-11
  - `package.json`, `package-lock.json` and workspace `package.json` no longer stale earlier logs (they changed in T44 and staled every P1 log). Dependency drift is still caught by `npm run verify`.
  - Also QD13 (found while doing it): a task's diff is its own commits plus unnamed follow-ups, so T45 no longer inherits T55a's harness change.
  - Evidence: qa/evidence/T55a.yaml. The parent signed H2 on 2026-12-12 in PR #3 review.
- **Checkpoint P1:** `npm run verify` green; fresh-context review done 2026-12-11 (14 findings: 12 fixed in 670ebcd and T42b; #8 → T55, #13 → T43; `docs/qa/verification.md`). Still open: AC ids reconciled with the todo (#2 rest) → T55.

## P2 — Real-user journeys (Rule 2)
- [x] **T43 Fake-mode server + synthetic seed** (M) — highest risk, first
  - `qa/e2e/server.ts` boots `buildServer` with fake `brainFor` / `pickBrain` / `voice`, temp dataDir (guarded), seeded synthetic settings, attempts and usage; fake brain replies keyed by image hash from `qa/fixtures/replies/`; 2–3 synthetic worksheet images (generator committed).
  - Changed in the build: replies match by hash **or pixel size**, because `web/src/photo.ts` re-encodes every photo as JPEG (bytes change, size does not). Review #13 closed here: a fixture image must be listed with its sha256 in its folder's `MANIFEST.json`; more media types; pasted base64 images. `test:live` now uses `sheet-1.png` (it read a private file that no checkout has).
  - Accept: `/api/grade` on a synthetic image returns the scripted reply marked by the real `verify` (api); no network and no keys needed (unit: boot with empty env).
  - Files: `qa/e2e/{server,seed}.ts(+tests)`, `qa/fixtures/{replies,images}/`, `qa/fixtures/make-images.py`.
- [x] **T44 Playwright + `verify-tutor` skill + J1** (M)
  - `@playwright/test` (`channel: 'chrome'`); skill with Launch / Doctor / Drive / Evidence / Cleanup / Helpers (QD6); feature files index; J1 check math sheet incl. confirm step, at iPad 820×1180; screenshot per step, video, trace, console errors = 0. Prove the skill once end to end, and confirm the evidence survives cleanup.
  - Accept: J1 green with video (ui); console clean (ui); evidence present after cleanup (api).
  - Files: `qa/e2e/playwright.config.ts`, `qa/e2e/journeys/j1-check.spec.ts`, `.claude/skills/verify-tutor/{SKILL.md,features/README.md,features/j1-check.md}`.
  - Built: `npm run verify:e2e` (builds web, boots a fresh fake server via Playwright `webServer`; `QA_REUSE=1` drives a launched one); output `qa/runs/<time>-<sha>-e2e/`.
    Skill helpers `launch.sh`, `doctor.sh`, `cleanup.sh`, `prove.sh`. J1 also checks the side effect (`POST /api/attempts` → saved 5).
    Added `qa/fixtures/replies/explain.json` so 听讲解 does a real `/api/explain` round trip offline. Playwright ffmpeg (1.4 MB) downloaded once for video.
  - Evidence: qa/evidence/T44.yaml. H1 is recorded in T44.yaml (2026-12-11).
- [x] **T45 J2 correct reading, J3 practice + print, J6 语文 help** (M)
  - Accept: each journey green with screenshots; J3 print = 2-page A4 PDF checked by size and content (ui, api).
  - Files: `qa/e2e/journeys/{j2,j3,j6}*.spec.ts`, feature files.
  - Built: synthetic 语文 `sheet-4.png` (generator; sheets 1-3 unchanged) and scripted replies `sheet-4`, `explain-chinese`, `practice`; synthetic stroke data routed in place of jsDelivr.
    J3 counts PDF pages from `page.pdf` (A4, CSS page size); `window.print` is replaced by a counter. Journeys also record failed requests.
  - Found by J2: an interrupted read-aloud revoked a `blob:` URL the audio element was still loading (console error, flaky 2/3). Fixed in `web/src/voice/playback.ts`.
  - Red checks: J3 with the answer-key page break removed → 1 page (red). Evidence: qa/evidence/T45.yaml.
- [x] **T46 J7 settings → next grade, J8 Lab, J9 parent lists** (M)
  - Mac viewport; J9 includes URL filter state, paging, empty state, 390 px no horizontal scroll. J7 cross-checks the trace row's model (side effect, not just the screen).
  - Accept: green with screenshots (ui); J7 side-effect check (api).
  - Files: `qa/e2e/journeys/{j7,j8,j9}*.spec.ts`, feature files.
  - Built: the fake server starts with placeholder keys (`fake-placeholder`, built from `KEY_VARS`) so both models are selectable; the seed has 24 calls (two pages).
    J9 takes expected counts from the API, because all journeys share one server per run. `net::ERR_ABORTED` (cancelled font loads) is not an error.
  - Red check: grading hard-wired to Qwen → J7 fails at step 4. Seen, not asserted: the 逐题对比 header columns in 识别测试 do not line up with the body.
  - Evidence: qa/evidence/T46.yaml.
- [x] **T47 J4 voice homework check, J5 voice help** (L→ split if needed)
  - Mic injection fixture (`getUserMedia` → MediaStreamDestination playing a WAV); scripted fake voice emitting `check_homework` / `show_writing` tool calls.
  - Accept: J4 marks on screen and in captions, attempts saved in the temp DB (ui, api); J5 strokes shown, no attempt saved (ui, api). Fallback per plan risk if blocked.
  - Files: `qa/e2e/fixtures/mic.ts`, `qa/e2e/fake-voice-script.ts(+test)`, `qa/e2e/journeys/{j4,j5}*.spec.ts`.
  - Built: the mic fixture is `qa/e2e/journeys/mic.ts` (not `fixtures/`). Child lines are macOS TTS WAVs (`qa/fixtures/make-audio.py`, deterministic) listed in
    `qa/fixtures/audio/MANIFEST.json` under `files`; S1 now reads `files` as well as `images` (harness change, so H1 below). The fake voice picks its script by the length of the first line.
  - Red checks: relay `tools?.flush()` removed → J4 fails at step 5; the runner's help-question check disabled → J5 fails at step 3. J4/J5 repeated 5× green.
  - Evidence: qa/evidence/T47.yaml. H1 signed by the parent (2026-12-11).
- [x] **T48 C6 coverage + e2e in `verify`** (S)
  - C6: every nav tab and `/api` / `/ws` route appears in the feature index; `verify` runs the journeys.
  - Accept: C6 fails on an unmapped route (unit); full `verify` < 5 min, report links screenshots and videos (api).
  - Files: `qa/src/checks/coverage.ts(+test)`, `qa/src/verify.ts`.
  - Built: C6 reads the features README's Features and Not driven yet sections; a trailing `/*` covers a prefix; a named path that
    is not a tab or route fails too (it caught `/api/models`, really `/api/brain/models`). Eleven routes are listed as not driven.
    `verify` points Playwright into its own run folder (`e2e/`); `src/journeys.ts` turns `e2e.json` into the report's Journeys table.
  - Red checks: C6 on the old map → 14 findings; `itemClass` never `unsure` → verify FAIL at test and e2e, J1 and J2 failed in the report.
    Full verify ≈ 36 s.
  - Evidence: qa/evidence/T48.yaml. H1 signed by the parent 2026-12-11.
- [x] **T48b P2 hardening from the review** (M) — all 12 done; #4 #8 #9 decided by the parent (QD14–QD16) — fresh-context review 2026-12-11, 12 findings (`docs/qa/verification.md`)
  - #3 WAVs were git-ignored, never committed: fixed (1fe2a25, narrow `.gitignore` exception; S1 refusal re-checked).
  - #2 a focused/skipped journey passed verify: `forbidOnly`, C7 over `.spec.ts` (+ `fixme`, `fail`), verify fails unless every journey passed and every Features J-id ran.
  - #5 `QA_REUSE` leaked into verify; fixed port: verify strips `QA_REUSE` and picks a free port.
  - #1 `ui` evidence accepted any existing file: a `journey:` ref must name a step screenshot of a journey that passed in the HEAD verify run.
  - #7 stale-log paths ignored unnamed follow-ups: use the same task commits as the diff.
  - #6 C6: any receiver and quote style; no wildcards.
  - #10 J5 "nothing saved" could not fail; #11 J7/J8 order-dependent; J7 `lastGrade` could read J6's row; #12 doctor temp check, cache claims.
  - Parent decisions (asked): #4 harness list to include `qa/e2e/`, `qa/fixtures/`, the skill; #8 task ids only right after `type(scope):`; #9 MANIFEST self-vouching.
  - Accept: each fix has a failing-first unit test or a red journey run (unit, api); parent decides #4 #8 #9 (human).
- **Checkpoint P2:** parent watches J1's video (two minutes, human) — done (T44 H1); fresh-context review (review) — done 2026-12-11, 12 findings → T48b.

## P3 — Evals (the AI brain)
- [x] **T49 Synthetic grading set** (M)
  - Generator: about 10 sheets (blanks, ○ >/</=, two-step word problems, a cut-off question, pinyin tones, characters), handwriting-like fonts, rotation, noise; `truth.json` per case; includes the ">" read as "<" case.
  - Accept: generator deterministic (same seed → same bytes; unit); truth schema validated (unit).
  - Files: `qa/evals/grading/{make-set.py,synthetic/}`, `qa/src/evals/truth.ts(+test)`.
  - Built: 10 cases `s01`–`s10` (flat folder: `<case>.png`, `<case>.truth.json`, `MANIFEST.json`), fonts 娃娃体 / 手札体 / 楷体 / 行楷, one random
    stream per case. Answers sit inside the ○ and the ( ), as on her sheets. R6 (s05, question 6 cut by the bottom edge) and R7 (s03, s10,
    correct > signs) now name these cases; their eval gate is T50. Truth `answer` + `n` fit `lab/score.ts`.
  - Red check: one mark flipped by hand in s03 → "marked wrong, but the calculator says right", and the byte comparison fails.
  - Evidence: qa/evidence/T49.yaml. H1 signed by the parent 2026-12-11 (sheets look like hers).
- [x] **T50 Eval metrics + compare (pure)** (M)
  - Accuracy per blank, silent misread (wrong and confidence ≥ `CONFIRM_BELOW`), confirm rate, guessed-skipped, extra items, run-to-run agreement, p50 / p90, cost per sheet; compare vs baseline with the spec gates.
  - Accept: each metric unit-tested on hand-made runs; doctored run with one extra silent misread fails compare (unit).
  - Files: `qa/src/evals/{metrics,compare}.ts(+tests)` (reuses `lab/score.ts`).
  - Built: `metrics(set, runs)` per model × effort; `compare(current, baseline, gates)` → failures and warnings. Matching reuses
    `lab/compare.ts` `readingKey`; blanks key by n + part (word problems). `gates.ts` is proposed, not committed (S4: the parent's).
  - Evidence: qa/evidence/T50.yaml. H1 done: the parent committed qa/src/evals/gates.ts (cfa4c8a).
- [x] **T51 Eval runner (replay + live)** (M)
  - `npm run eval -- grading --mode replay|live --models --effort --repeats --budget --set synthetic|real`; cache forced off; cost estimate before live; `requireSpend()`; real set read-only from `backend/data/lab`; results into `qa/runs/`.
  - Accept: replay run free and green (api); live refuses without `ALLOW_SPEND` and over budget (unit).
  - Files: `qa/src/evals/{run,grading}.ts(+tests)`.
  - Built: `run.ts` (I/O edge) over `grading.ts` (each case through `gradePhoto`, no cache), `replies.ts` (record / replay
    provider), `cases.ts` (synthetic set; real set read-only, Lab runs linked to labels by photo), `budget.ts`, `plan.ts`,
    `args.ts`. Live prints the estimate from the model names before reading any key, then checks `ALLOW_SPEND` and
    `--budget`, and writes `replies.json` so later replays are free. Synthetic replay waits for T52's recorded replies
    (`qa/evals/baselines/grading-synthetic-replies.json`) or `--from`. Lab labels have no parts, so `metrics` pairs the
    steps of one question by n and order. New: `qa/src/evidence-files.test.ts` (every evidence file must parse).
  - Real replay (free): 12 Lab runs on 6 of the 7 labelled photos; high effort 94–100 %, no silent misreads; the Lab files
    byte-identical after. The 7th photo's two runs predate the kept reply text.
  - Found (pre-existing, Lab): editing a two-step label sets both steps (`setAnswer` by n,
    `web/src/lab/TruthEditor.tsx`); `lab/score.ts` scores by n only, so a two-step question's 算式 is compared with the
    答 reading. Her 7 labels are intact (no step copied over the other). Fixed in T51b.
  - Evidence: qa/evidence/T51.yaml. Open for the parent: H1 (review the eval runner).
- [x] **T51b Lab word problems: a row, a label and a mark per step** (S) — the parent asked 2026-12-11 ("fix the 2 existing lab bugs")
  - One rule, `shared/src/items.ts`: an item is its n and its order among the items with that n (`itemKeys`); expected
    items that name their step match by step (`pairItems`). Used by the Lab's scoring, model comparison, table and
    label editor, and by the eval metrics. Labels now keep `part`; older labels pair by order.
  - The same root cause also collapsed a word problem's two steps into one row of 逐题对比 and hid a 算式 disagreement.
  - J10 (new; sheet-5 with two word problems, scripted to 80% like J8 so the shared 准确率汇总 does not depend on order).
    Red on the old code: 3 rows instead of 5. CLAUDE.md R29.
  - Evidence: qa/evidence/T51b.yaml. Open for the parent: H1 (review J10, sheet-5 and the metrics change).
- [x] **T52 Baselines** (S) — spends ≈ ¥2 (approved Q3); needs H1 for the real set
  - Qwen low and DeepSeek low, N=3, synthetic + real; commit baselines; record the measured noise band; vet latency with the benchmark checklist questions.
  - Accept: baseline files committed (eval); report in `docs/qa/baseline-2026-12.md` with spend (eval).
  - Files: `qa/evals/baselines/*.json`, `docs/qa/baseline-2026-12.md`.
  - Free part done (8e9c70b): `npm run eval:baseline -- <run>/eval.json` (live, clean tree only; totals and the noise
    band per model × effort; the synthetic replies for free replays) and `npm run eval:compare -- <run>/eval.json`
    (against its set's baselines under GATES). Estimate ≈ ¥2.06 off-peak (synthetic ¥1.21, real ¥0.85), ≈ ¥3.31 at
    DeepSeek's peak. Waiting for the parent to run the two live commands (keys and ALLOW_SPEND are theirs).
  - First live run (c61c9fb, ¥0.72): Qwen low guessed the cut-off s05 #6 in 2 of 3 synthetic repeats (gate
    guessedSkipped 0 stays absolute, parent 2026-12-11), and the real set paired by number alone mis-scored relabelled
    sheets. Fixed: text-first pairing (c86e013; free re-score of the real replies: Qwen 82.9% → 84.6%, silent misreads
    6 → 1) and T52b. Baselines come from a fresh live run after T52b. Evidence: qa/evidence/T52.yaml.
  - Baseline run (302edb9, ¥0.82): report in docs/qa/baseline-2026-12.md. The noise was wider than the fixed gates
    (DeepSeek synthetic 6.4 points, real set 10–15), so (parent 2026-12-11) each baseline widens the gates to its own
    band, a cut-off guess stays absolute and the real set is report-only (7d223ea; gates.ts with the parent).
- [x] **T52b Cut-off prompt** (XS) — R6
  - The grading prompt skips a question cut by the photo edge even when its answer can be read (4653868).
  - Accept: prompt test (unit, red on the old prompt); the next live synthetic run guesses no cut-off question (eval).
  - Evidence: qa/evidence/T52b.yaml. Confirmed live on 302edb9: Qwen low guessed 0 cut-off questions in 3 repeats.
- [ ] **T52c DeepSeek blank ○** (S) — opened 2026-12-11 (parent), not started
  - DeepSeek low reads ○ answers (>, <, =) as "" at confidence 0.85–1 (s03 in 2 of 3 repeats), so she is never asked.
  - Options: a prompt rule for ○, or the calculator marking a blank ○ reading as unsure (deterministic, free to test).
  - Accept: a unit test on the chosen seam; a live synthetic run shows DeepSeek's silent misreads on s03 gone (eval).
- [x] **T53 Practice + explain eval** (M) — split 2026-12-11 into T53a (free) and T53b (judge, needs H2 and a live run)
  - Deterministic checks (6 questions, levels non-decreasing, answer == calculator, Grade 1 range, skill, no duplicates, tip examples); rubric judge (different family from the generator); calibration vs H2 labels.
  - Accept: deterministic checks unit-tested (unit); judge agreement reported; gate only if ≥ 80 % (eval); since
    2026-12-12 also kappa ≥ 0.4 and half the parent's noes caught (R31).
  - Files: `qa/src/evals/{practice,explain,judge}.ts(+tests)`, `qa/evals/practice/rubric.md`.
- [x] **T53a Practice + explain deterministic checks** (S)
  - `npm run eval -- practice`: replay of the app's own practice/explain calls (read-only) or a live run's replies; live
    asks the practice model for every skill × K sets and explains the synthetic sheets' wrong answers (parent runs it).
  - Checks also: three choices for English/语文, a hint that gives the answer (practice and explain), answer-first,
    ends with the answer, 3–6 sentences, sentences ≤ 30 characters (● dots not counted).
  - First replay (13 of her app's calls): **25 of 36 Chinese practice hints give the answer** (48 of 72 counting English hints, after T53c's count fix) ("8-4=4，4 分成 2 和 2，给 2 个");
    explanations: 1 of 7 clean (long or too many sentences). Evidence: qa/evidence/T53a.yaml.
- [x] **T53c Practice hint never gives the answer** (S) — R30, parent 2026-12-12 (prompt rule + code guard)
  - `shared/src/hint.ts`: a hint gives the answer when it names it more often than the question does (either language;
    a run of ● is its number); `fixItem` removes such a hint; the practice prompt asks for a hint that points to the
    next step (4e0a518, 1313467). Chinese-character answers are not judged.
  - Live run on 63737ad (¥0.49 of an estimated ¥3.23; 42 practice sets × 6 and 24 explanations): **0 of 504 hints**
    give the answer (her app before: 48 of 72, counting English hints ending in "N." that T53a's first count missed).
    The run exposed false alarms, fixed: 8 operand hints ("□ + 2 = 4" → "去掉 2 个") would have been removed, and 40
    clock / shape / counting questions were flagged unchecked. Left: one set of 6～10 used 14 (range); explanations
    17 of 24 clean (7-sentence ones, long sentences). Replies: qa/evals/practice/live-20261212-63737ad-deepseek-low.replies.json.
- [x] **T53b Rubric judge + calibration** (M) — parent 2026-12-12: stricter gate, judge report-only
  - Judge from the other family (practice by DeepSeek → Qwen judges), rubric `qa/evals/practice/rubric.md`, agreement
    with the parent's labels. Gate (R31): ≥ 20 labelled cells, ≥ 80 % agreement, kappa ≥ 0.4, half her noes caught.
  - Built: `qa/src/evals/{rubric,labels,judge,judge-jobs,judge-report,judge-cli}.ts`; `npm run eval:labels` wrote
    `qa/evals/practice/labels.yaml` (14 practice sets, 8 explanations from the live run; 88 yes/no cells, parent-filled).
  - Live judge (Qwen, ¥0.07; replies `qa/evals/practice/judge-live-20261212-220f040-qwen-low.replies.json`): 84.1 %
    agreement, which passed the old ≥ 80 % rule, but the parent said yes to 83 of 88, so always-yes scores 94.3 %;
    kappa −0.08, 0 of her 5 noes caught, 9 false alarms (7 on hints, P4: the judge is far stricter than she is).
    **Not usable as a gate; report only.** Evidence: qa/evidence/T53b.yaml.
  - Her noes the judge missed: p13 P3 (the six levels feel the same; the hardest should be e.g. "猫要比狗多 2 条，
    该给几条？"); e02 E1/E2, e03 E1, e08 E3 (explanations count or reverse instead of 凑十 / 破十) → T53d.
- [x] **T53d Explanations teach the Grade 1 method** (S) — parent 2026-12-12 (from the T53b labels)
  - Crossing ten is taught by 凑十法 (5 + 6: 5 = 1 + 4, 4 + 6 = 10, 10 + 1 = 11) and 破十法 / 平十法 (16 − 8: 16 = 10 + 6,
    10 − 8 = 2, 2 + 6 = 8; 11 − □ = 3: 11 → 10 is 1, 10 → 3 is 7, so 8), never by counting one by one or by
    "reverse thinking" alone.
  - Done: EXPLAIN_RULES says so, with examples not in the synthetic set (8 + 4, 13 − 7, 12 − □ = 4); rubric E3 asks it;
    `make-ten` explain check (`qa/src/evals/make-ten.ts`): a question whose formula crosses ten (also a missing number,
    solved) needs an explanation that goes through 10. Word problems without a formula are left to the judge.
  - Before (63737ad live run, old prompt): **make-ten 10 of 24 explanations** (11 − □ = 3, 16 − 8, 5 + 6 every time;
    3 + 9 once); the check matches the parent's three noes (e02, e03, e08) and passes the 凑十 ones she said yes to.
  - First live re-run (b45b6ef, ¥0.11): **make-ten 0 of 24**, explanations clean 12 of 24 (8 before), but long sentences
    3 → 8 (31–46 characters: the prompt's comma-joined 凑十 examples were copied) and 7–8 sentences 4 → 5. Examples now
    one step per sentence ("把 4 分成 2 和 2。8 + 2 = 10。10 + 2 = 12。"). One hint flagged because the answer (10)
    is also the 凑十 middle step: s04 "…8 + 2 = 10，10 + 3 是多少呢？".
  - After (07c7159, ¥0.10; replies `qa/evals/practice/live-20261212-07c7159-deepseek-low.replies.json`): **make-ten 2 of
    24** (10 before), explanations clean **16 of 24** (8 before), long sentences 2 (3 before), 7 sentences 5 (4 before).
    The 2 left are both "10 ○ 5 + 6": in a comparison the model states "5 + 6 = 11" without making ten. Evidence:
    qa/evidence/T53d.yaml.
- **Checkpoint P3:** baselines + compare shown failing on the doctored replay (eval); fresh-context review (review).
  - Baselines committed by the parent (c5faeda); doctored replays fail, undoctored passes: qa/evidence/logs/T52-p3-doctored-replay.txt.
  - Fresh-context review done 2026-12-12: 15 findings (table in docs/qa/verification.md) → T53e (13 fixed) and T52d (#5, #8).
- [x] **T53e Checkpoint P3 review fixes** (M) — parent 2026-12-12 (replay strict, live band ÷ √repeats)
  - #1 `eval:` evidence is a fresh captured log or a run's eval.json (recorded data under qa/evals/ only alongside one);
    #2 replay never widened, live widened by band ÷ √repeats; #3 a judge cell it skipped is not caught and coverage must be
    full; #4 on a cut-off sheet any reading the truth cannot place is a guess; #6 T52b AC2 reworded; #7 judge-cli refuses a
    bad --mode / --budget, liveRefusal a non-positive budget; #9 a baseline with no run row fails; #10 a drop of exactly
    the gate passes; #11 hint rule: NFKC, "答案是 / 填 N", 第N步; #12 `?` is a blank in make-ten; #13 more than six
    questions is a finding; #14 the real set's practice report keeps the table only; #15 blank counts per pass.
  - Evidence: qa/evidence/T53e.yaml.
- [x] **T52d Grading marks and failed calls** (M) — parent 2026-12-12 (P3 review #5, #8)
  - The eval scores readings only: a wrong `check` that marks her right answer wrong is invisible. Add the final,
    calculator-verified mark per item vs `truth.mark` (a "silent wrong mark": marked wrong at high confidence, truth right),
    count failed calls, compute silent misreads over blanks that were read. Gate proposals for gates.ts (parent commits,
    S4); baselines re-derived from the stored replies where possible (free), else one live run (≈ ¥1, parent).
  - Built: readings keep the mark she sees (`itemStatus`, after the calculator); metrics `marked`, `wrongMarks`,
    `silentWrongMarks` (+ rate, not asked first), `missedMistakes`; silent misreads over blanks of calls that answered;
    compare gates `silentWrongMarkRise` and `failedRise` (optional: unset only warns; a baseline without marks only
    warns); live widens the marks gate by its band ÷ √repeats; `eval:baseline -- --add-marks <replay eval.json>` adds
    marks to a live baseline from a replay of its own replies (refused if the replay reads differently). Report columns.
  - Synthetic replay (302edb9 replies): Qwen 0 wrong marks; DeepSeek 3 right answers shown ✗ (1 silent: s09 "=" read
    "⊖" at 0.9; 2 asked: "<" read ">" at 0.45) and 1 mistake shown ✓ (s10 ">" read "<" at 0.8). All four come from
    misreads; no wrong `check` on the synthetic set. Real set: Lab labels carry no marks, so no mark metrics there.
  - The parent committed gates.ts (`silentWrongMarkRise: 0`, `failedRise: 0`) and the baselines with marks (3558bd2);
    the stored replies compare PASS. Evidence: qa/evidence/T52d.yaml.

## P4 — Independent grading (Rule 3)
- [x] **T54 Reviewer brief + `review:codex`** (S)
  - T57 suspended external launches on 2026-12-12. Only local `--prompt-only` preparation is available.
  - Original design for `qa/prompts/review.md` (inputs: spec ACs, diff, evidence report; must list "tests that would pass with a wrong implementation"); script runs `codex exec`, refuses if the diff contains images, sqlite or `.env`.
  - Accept: redaction refusal unit-tested (unit); one real Codex review saved (review).
  - Files: `qa/prompts/review.md`, `qa/src/review-codex.ts(+test)`, `qa/src/review-codex-cli.ts(+test)`.
  - Done 2026-12-12: three Codex rounds on its own commits (10 + 9 + 7 findings; 24 fixed, 2 rejected with reasons), table in `docs/qa/verification.md`. The final prompt is screened, not just the diff; the key/image matchers pre-commit shares got stricter. `--prompt-only` gives the fresh-context Claude reviewer the same prompt (T57). Whole branch: 930 KB prompt, under the 1024 KB default. Evidence: qa/evidence/T54.yaml. H1 signed by the parent 2026-12-12.
- [x] **T55 Mutation testing** (S)
  - Stryker (vitest runner) on `shared/src/verify.ts`, `backend/src/brain/parse.ts`; add tests for surviving mutants.
  - Also the gate itself (P1 review #8): `qa/src/commands.ts`, `qa/src/evidence.ts`, `qa/src/checks/corrections.ts`. And (review #2 rest) `verify:done` reconciles evidence AC ids with the task's Accept lines.
  - Accept: score ≥ 85 % on `verify.ts`, reported for `parse.ts` and the gate files (unit).
  - Files: `shared/stryker.config.json`, `shared/src/verify.test.ts`, `backend/src/brain/parse.test.ts`.
  - Done 2026-12-12: `npm run mutate` (≈ 30 s). verify.ts 82.9 → 94.9 % (breaks below 85 %), parse.ts 72.8 → 96.7 %, evidence.ts 90.5 %, corrections.ts 93.1 %, commands.ts 63.9 % (252 survivors → proposed T55b). verify:done now reconciles evidence with the Accept lines (review #2 rest closed). Table and equivalent mutants: `docs/qa/verification.md`. Evidence: qa/evidence/T55.yaml. H1 signed by the parent 2026-12-12 (yes to T55b and to mutate inside verify).
  - Done as T55a (QD12). Freshness tax (seen after T44): a shared manifest (`package.json`, `package-lock.json`, `qa/package.json`) changed by a later task stales every earlier log whose commits touched it, so all P1 logs had to be re-captured. Proposal: manifests are not a task's own paths (dependency drift is covered by `verify`). Harness change, so the parent decides.
- [x] **T55c `npm run mutate` inside `npm run verify`** (XS) — parent 2026-12-12
  - Step `mutate` after `test`, before `build`; verify fails when verify.ts drops below 85 %.
  - Accept: the step order is unit-tested (unit); a verify run at HEAD shows the step passing (api: @run/report.md); the parent's decision (human).
  - Evidence: qa/evidence/T55c.yaml.
- [x] **T55b Mutation gaps in the guard (`qa/src/commands.ts`)** (M) — parent 2026-12-12
  - Done 2026-12-12: 63.9 → 93.7 % (`qa/src/commands.test.ts`, 130 cases); found and fixed a quoted-redirect bypass (R37); two gaps left for the parent (fail-open depth cap, curl to the merge endpoint). H1 signed 2026-12-12.
  - 252 surviving mutants (63.9 %): allow and deny list members (harmless programs, interpreters, SQL verbs, `--mode=live` forms), regexes and conditions. One should-block / should-pass case per real gap; equivalent and static mutants listed in `docs/qa/verification.md`.
  - Accept: commands.ts score reported before and after, with tests for the real gaps (unit); the mutate log shows the new score (api).
- [x] **T56 `verify:selftest`** (M)
  - Seeded bug patches applied in a temp worktree (revert `pageFor`, flip ">", double the explain call, test writes to `backend/data`, unmapped route); each must make `verify` fail, naming the right check.
  - Accept: every seeded bug caught (api).
  - Files: `qa/selftest/*.patch`, `qa/src/selftest.ts`.
- [x] **T56b C4 sees a page called inside pageFor** (S, parent said yes 2026-12-12)
  - T56 found that `return Page ? Page() : …` in `pageFor` and `PAGES[path]?.()` pass C4; only J3's 60 s timeout catches them.
  - Accept: C4 flags both forms with no new finding on the current tree (unit); a sixth seed `pagefor-inline` is caught by checks naming C4 (api).
  - C4 caught the sixth seed at 672fb98. See `qa/evidence/T56b.yaml`. H1 signed 2026-12-12.
- [x] **T57 Dogfood review of the whole branch** (S)
  - Fresh-context reviewer + Codex on `origin/main...HEAD`; each finding fixed test-first or rejected with a reason.
  - Accept: review table in `docs/qa/verification.md` (review).
  - Six reviews through 6ddd45f. See `docs/qa/T57-triage.md` and `qa/evidence/T57.yaml`. H1 signed 2026-12-12.
  - Parent decision on 2026-12-12 — defer the five gate changes and the separate missed-blank measure. Keep external reviews suspended until stronger isolation is available.
- **Checkpoint P4.**

## P5 — Learning loop
- [x] **T58 Agent scorecard** (S)
  - From evidence files + git log: per task, gate green on first `verify`, reviewer findings, escapes (bugs found after done, tagged in commits `escape:`).
  - Accept: scorecard generator unit-tested; `docs/qa/scorecard.md` produced (unit, api).
  - Files: `qa/src/scorecard.ts`, `qa/src/scorecard-cli.ts` and their tests.
  - Done 2026-12-12. `npm run scorecard -- --check` reproduces `docs/qa/scorecard.md` from Git and portable evidence. The parent signed H1 on 2026-12-12. See `qa/evidence/T58.yaml`.
- [x] **T59 Playbook + release** (S)
  - `docs/qa/playbook.md`: the concepts guide made project-agnostic, linking each rule to its file here; CHANGELOG, v0.3.0; `code-review-and-quality` → push → PR → `shipping-and-launch` checklist.
  - Accept: parent reviews the playbook (human); PR open (api). Merge only on the parent's go-ahead.
  - Draft [PR #3](https://github.com/snowshine0216/tutor-app/pull/3) is open against main. [Checklist and rollback](../docs/qa/release-0.3.0.md). Evidence in `qa/evidence/T59.yaml`. The parent signed H1 on 2026-12-12.
- **Checkpoint P5 complete.** Release preparation and PR review are complete. Merge, tag and deployment require separate approval.

## Human tasks
- [x] **H1** Label the 7 photos in 识别测试 (before T52). Done 2026-12-11: 7 lab fixtures, all with ground truth (41 answers, all math), in the main checkout's lab store (never in git).
- [x] **H2** Label about 20 practice / explain items (before T53 closes). Parent labelled 88 cells in `qa/evals/practice/labels.yaml` (22 items, yes/no).
- [x] **H3** Approve QD6–QD8 (pstack) with this plan. Approved 2026-12-11.
