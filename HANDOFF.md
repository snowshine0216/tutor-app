# Handoff

## 2026-12-18 · 拍照读题

**Changes required before merge.** Start with the [current agent handoff](tasks/handoff-photo-reading-turns.md)
and [verification report with offline reproduction](docs/qa/photo-reading-verification-f26840d.md).
The review covers `fix/photo-reading-turns` at `f26840d`. The release entries below belong to earlier work.

## Active work

- **v0.6.6 (2026-12-15, release prepared).** Branch `snowshine0216/v0.6.6-sub-questions` from `main` @ ffc2f4c (0.6.5 merged as PR #11
  before T102 was pushed). T102 (D71, R76): sub-questions are their own questions; only a choose-one or maths answer is marked.
  [Release note](docs/qa/release-0.6.6.md). Live re-read PASS (¥0.0094). Waiting for the parent: the merge, the family server restart,
  the iPad smoke test (both sheets).
- **v0.6.5 (2026-12-15, release prepared).** Branch `snowshine0216/v0.6.5-reading-next` from `main` @ c7fc654 (0.6.4 merged).
  [Spec](docs/SPEC-v0.6.5.md) · [tasks](tasks/todo-v0.6.5.md) · [release note](docs/qa/release-0.6.5.md). Parent's report: a 语文 sub-question saved
  under the wrong stem (R72, fixed in `groupSteps`), and 拍照读题 read only question 1, never read options, could not check her answer and went
  silent (R73–R75). Now: every question with 下一题, options read on the tap, answers checked by code (text and the voice tool `check_answer`),
  voice at the question on screen, the stall notice shown. Verify PASS on 591d7c1. Waiting for the parent:
  1. The live read (about ¥0.10; guard G5 blocks the agent):
     `! ALLOW_SPEND=1 npx tsx ~/Work/agent/tutor-v065/live-read.ts qa/runs/20261215-t96-live-read.json`, then compare with the release note.
  2. The merge (the PR touches prompts, so `merge:safe` should refuse), the family server restart, the iPad smoke test in the release note.
  3. Why the voice went silent is still unknown: if it happens again, the server's `voice …` lines go into R75.
- **v0.6.4 (2026-12-14, release prepared).** Branch `snowshine0216/v0.6.4-voice-watchdog` from the 0.6.3 branch (a0f204e).
  [Spec](docs/SPEC-v0.6.4.md) · [tasks](tasks/todo-v0.6.4.md) · [release note](docs/qa/release-0.6.4.md). The parent's report: after a
  photo in 聊一聊, "yes go on" got no answer (R71). Three live runs (parent-approved) could not reproduce it on the server. So the
  page now notices 8 s of silence after her line, says 喵老师没听到 and reconnects about the same photo (T93, J18), and the server logs each
  voice session by ids and codes (T92). A save dedup (D64) was tried and dropped, because D18 already counts a sheet once.
  Verify PASS on 1c27374. Waiting for the parent: the merge, the family server restart, then a live iPad try (release note).
  If it happens again, the server lines (`voice …`) go into R71.
- **v0.6.3 (2026-12-14, release prepared).** Branch `snowshine0216/v0.6.3-short-reading` from `main` @ 8a7acd7 (0.6.2 merged).
  [Spec](docs/SPEC-v0.6.3.md) · [tasks](tasks/todo-v0.6.3.md) · [release note](docs/qa/release-0.6.3.md). H1 reading a question is
  just reading it (R69), H2 numbers in English text spoken in English via `shared/src/spoken.ts` (R70). Parent 2026-12-14: R60/R61
  box teaching stays; one rule for 聊一聊 and 拍照读题. PR #9 merged to `main` as c487471 on the parent's go-ahead (2026-12-14).
  Waiting for the parent: restart the family server on 0.6.3, then the live 聊一聊 smoke test from the release note.
- **v0.6.2 (2026-12-14, release prepared).** Branch `snowshine0216/v0.6.2-choice-boxes-matching` from `main` @ ce549dd.
  [Spec](docs/SPEC-v0.6.2.md) · [tasks](tasks/todo-v0.6.2.md) · [release note](docs/qa/release-0.6.2.md). Fixes G1–G3 and R68
  (ledger R64–R68). Live synthetic eval 15 sheets × 3: Qwen (6bb9486, ¥0.16) and DeepSeek (b009e72, ¥0.24) both 99.0 %, 0 silent
  misreads, 0 wrong marks. Version 0.6.2 committed (66e6f7e). Waiting for the parent:
  1. Commit the re-recorded baselines (left in the working tree; guard G2 lets only the parent commit them):
     `git add qa/evals/baselines && QA_APPROVED_GATE_CHANGE=1 git -c core.hooksPath=.githooks commit -m "test(eval): T88 rebaseline the synthetic grading set with s13–s15"`.
  2. Then the agent runs `npm run verify` on that head, pushes and opens the PR to `main`; the parent merges (it touches
     `verify.ts` and the grading prompt, so `merge:safe` refuses), restarts the family server and re-checks the two photos.
- **v0.6.1 (2026-12-13, release).** Branch `snowshine0216/v0.6.1-teach-options-photo` from `main` @ 6aa3d39.
  [Spec](docs/SPEC-v0.6.1.md) · [tasks](tasks/todo-v0.6.1.md). The parent's evening report F1–F7: HANDOFF merge rule, grading latency,
  Settings/Lab on the iPad, knowledge boxes taught first (拍照读题 and 聊一聊), every option explained after a miss, one photo = one
  conversation in 聊一聊, an option ("Take a photo.") is an answer, not a command. Ledger rows R58–R62.
  Done with the parent 2026-12-13: grading effort kept **low** (A/B in spec D50, scored with the R63 pairing, T80); iPad
  check of 设置 and 识别测试 passed; version 0.6.1, [release note](docs/qa/release-0.6.1.md), PR to `main` merged on the parent's go-ahead.
  Waiting for the parent:
  1. Restart the family server on 0.6.1 (release note), then a live 聊一聊 try of F4–F7.
  2. In 识别测试, change the bigger sheet's `20 ○ 11` label from `>` to empty: she left the circle empty.
- **v0.6.0 (2026-12-13).** [PR #6](https://github.com/snowshine0216/tutor-app/pull/6) **merged** to `main` as 6aa3d39 (08:40).
  s11/s12 were recorded live and rebaselined by the parent (6932542). Still open: the original 大小 photo goes only into the
  ignored `qa/evals/private/`.
- **Merging and deploying (CLAUDE.md).** `npm run merge:safe -- <pr>` merges a low-risk PR on its own (`qa/src/merge.ts`
  decides). Any other PR, tags, deploys and restarting the family server wait for the parent's go-ahead.
- Commit with `git -c core.hooksPath=.githooks commit` (shared hooks path points at the main checkout).

- **v0.3.0 candidate, 2026-12-12.** [Draft PR #3](https://github.com/snowshine0216/tutor-app/pull/3)
  from `snowshine0216/agent-verification` to `main`. Keep this explicit base even though GitHub defaults to `trunk`.
  [Plan](tasks/plan-qa.md) · [tasks](tasks/todo-qa.md) · [playbook](docs/qa/playbook.md) · [pre-launch checklist and rollback](docs/qa/release-0.3.0.md).
- **Reviews.** T58 H1 signed 2026-12-12. The parent reviewed and signed T55a H2 (task ownership) and T59 H1 (playbook) on 2026-12-12.
  T59 and P5 preparation are complete. Merging follows the rule above (merge:safe for low-risk PRs); tagging and restarting the family server need the parent's go-ahead.
- **Evidence.** Fresh checkout `5906a26` passed all 1,586 tests and 10 journeys with no provider keys.
  The [scorecard](docs/qa/scorecard.md) includes T59. Run `npm run scorecard -- --check` to reproduce it.
  Run `npm run verify` on clean HEAD, then `npm run verify:done -- T59` and inspect any outstanding human criteria.
  The latest run is named in `qa/runs/latest`.
- **Safety.** External reviews are suspended until stronger isolation is verified. Keep the
  [six follow-ups](docs/qa/T57-triage.md#follow-ups-reserved-for-separate-review) separate.
  Git's shared hooks path points to the main checkout, which currently lacks the hook. Use
  `git -c core.hooksPath=.githooks commit` in this checkout. Leave shared configuration and foreign worktrees alone.
- **Next (v0.3, historical).** Superseded by the merges of PR #5 and PR #6.
  Other open product work includes T52c (DeepSeek blank ○), the T53d comparison case (2/24) and p13 (practice levels).
  The previous provider's worktree has been left untouched. The shared fix and unfinished tests were recovered into this branch.

<details>
<summary>Earlier QA milestones and replay instructions (historical)</summary>

- **QA harness (2026-12-11):** spec `docs/SPEC-qa.md` **approved** (Q1–Q7 = recommendations); study guide `docs/qa/concepts.md`; plan `tasks/plan-qa.md`, tasks `tasks/todo-qa.md` (T38–T59, human H1–H3). Branch `snowshine0216/agent-verification` (from `main` 049eacd). Plan and QD6–QD8 approved. **P1, T42b, T42c, T43 done:** all PROVEN by `npm run verify:done` (db901ab). T42c (QD10): `npm run merge:safe -- <pr>` merges low-risk PRs; bare `gh pr merge` still asks. T43: `npm run qa:serve` (fake-mode app on :8788, empty env) and `npm run qa:smoke`; synthetic sheets in `qa/fixtures/images/` (generator + MANIFEST); replies in `qa/fixtures/replies/` match by hash or pixel size (the web app re-encodes photos). Evidence: `npm run evidence:log -- <name> '<cmd>'`; re-capture in order (other logs, commit, verify, P1-done, commit, verify) with a `set -e` script. T42d (QD11): a human AC is closed by `parent: <date> <what was seen>`; merge:safe still waits for the parent on any human AC. The parent signed off T41 AC4 and the P1 harness review on 2026-12-11. **T44 done:** `npm run verify:e2e` (Playwright, installed Chrome, iPad viewport, screenshots/video/trace in `qa/runs/<time>-<sha>-e2e/`), skill `.claude/skills/verify-tutor/` (launch/doctor/cleanup/prove scripts, feature map, J1). Open for the parent: T42d H1 (sign-off rule, at the P1 PR), T44 H1 (watch the J1 video), H1/H2 labels. **T45 done:** J2 (correct a reading), J3 (practice + 2-page A4 print), J6 (语文 怎么拼/怎么写); J2 found and fixed a read-aloud blob-URL console error in `web/src/voice/playback.ts`. T55a (QD12 manifests, QD13 task = own commits). **T46 done:** J7 (model switch, ledger cross-check), J8 (识别测试 accuracy), J9 (parent lists, URL state, 390 px); the fake server uses placeholder keys from `KEY_VARS`. H1 labels done (7 fixtures). T42d H1 signed. **T47 done:** J4 (voice homework check: injected mic plays TTS WAVs, scripted fake voice calls check_homework/record_attempt, attempts saved on 结束) and J5 (show_writing, help question not an answer); S1 accepts MANIFEST `files`. T47 H1 signed. **T48 done:** check C6 (every nav tab and `/api`/`/ws` route is in the features README, under Features or Not driven yet, and every named path exists) and `npm run verify` runs J1–J9 (≈36 s) with a Journeys table linking videos, traces and screenshots. Open for the parent: T55a H2 (review at the P1 PR), T48 H1 (gate change, Not driven yet list). Checkpoint P2 fresh-context review done: 12 findings, all fixed in T48b; the parent agreed QD14 (journeys/fixtures/skill are harness), QD15 (task ids only right after `type(scope): `), QD16 (commit door regenerates synthetic media). The WAVs had never been committed (`*.wav` ignored); fixed. ui evidence is now `journey: J<n> :: <step>`, judged against the HEAD verify run. **T49 done:** 10 synthetic grading cases in `qa/evals/grading/synthetic/` (generator `make-set.py`, truth checked by the calculator in `qa/src/evals/truth.ts`). Open for the parent: T48b H1 (gate changes), T49 H1 (do the sheets look like hers?), T55a H2. **T50 done:** `qa/src/evals/metrics.ts` + `compare.ts` (pure; gates passed in). QD14–QD16 accepted and implemented (T48b). The parent committed `qa/src/evals/gates.ts` (cfa4c8a) and signed T45, T46, T48, T48b, T49 and T50 H1 on 2026-12-11. Still open for the parent: T55a H2 (at the P1 PR), H2 labels (before T53 closes). **T51 done:** `npm run eval -- grading` (replay free; live guarded by estimate → ALLOW_SPEND → budget); a free replay of 12 Lab runs on 6 labelled photos left the Lab byte-identical. Found two pre-existing Lab bugs (editing a two-step label sets both steps; Lab scoring by n only); **T51b fixed them** at the root (`shared/src/items.ts`, J10, R29). Open for the parent: T51 H1, T51b H1. **T52:** `eval:baseline`, `eval:compare` (8e9c70b); text-first pairing (c86e013); **T52b** cut-off prompt (4653868, confirmed live). Baselines recorded from the parent's live runs on 302edb9 (¥0.82; report `docs/qa/baseline-2026-12.md`). Parent 2026-12-11: gates widen to each baseline's noise band, cut-off guess absolute, real set report-only (7d223ea); T52c (DeepSeek blank ○) opened, not started. The parent committed gates + baselines (c5faeda). **T52 and T52b done**, P3 log `qa/evidence/logs/T52-p3-doctored-replay.txt`; R6/R7 now enforced by baseline tests; verify PASS and all 22 tasks PROVEN at 10cd5a7. The parent signed T51/T51b/T52 H1 (2026-12-11). **T53 split:** T53a done (`npm run eval -- practice`, deterministic practice/explain checks; replay of the app's own calls found 25 of 36 Chinese practice hints giving the answer). **T53c done** (R30): live practice run on 63737ad (¥0.49) — 0 of 504 hints give the answer (48 of 72 in her app before); its false alarms fixed (operand hints kept, clocks/shapes not 'unchecked'); replies committed in `qa/evals/practice/`. The parent signed T53a/T53c H1 (2026-12-12). **T53b done** (R31): the parent labelled 88 cells (`qa/evals/practice/labels.yaml`); live Qwen judge (¥0.07, replies in `qa/evals/practice/`) agreed 84.1 %, but she said yes to 83 of 88 (always-yes 94.3 %), kappa −0.08, 0 of her 5 noes caught → parent chose a stricter gate (≥ 80 % **and** kappa ≥ 0.4 **and** half her noes caught); the judge is report-only. **T53d** (R32, from her notes): explanations cross ten through 10 (凑十法 / 破十法), never by counting; prompt rule, rubric E3, `make-ten` explain check; before = 10 of 24 explanations on the old prompt. T53 done. **T53d done** (machine evidence): live on 07c7159 (¥0.10) make-ten 2 of 24 (10 before; both "10 ○ 5 + 6" stating 5 + 6 = 11 inside a comparison), clean explanations 16 of 24 (8 before); a first re-run showed comma-joined 凑十 examples were copied into long sentences, fixed (one step per sentence). The parent signed T53d H1. **Checkpoint P3 review done** (2026-12-12, fresh-context agent): 15 findings, table in `docs/qa/verification.md`; 13 fixed in **T53e** (R33 eval evidence must be a fresh log/eval.json; R34 replay never widened, live widened by band ÷ √repeats — parent; R35 judge skips count against it; renumbered cut-off guesses; hint rule NFKC / 答案是 N / 第N步; args + budget validation; >6 questions; real-set practice report table only). The stricter eval-evidence rule surfaced stale logs (all re-captured; T52/T52b now cite `qa/evidence/logs/T52-baselines.txt`). Re-capture order that works: other logs → commit → verify → P1-done alone → commit → verify → T42d-signoffs → commit → verify (both run verify:done, which needs a clean tree and a report at HEAD). The parent signed T53e H1. **T52d done** (R36): the grading eval measures the marks she sees (right answers shown ✗, silent / all; mistakes shown ✓) and failed calls; silent misreads over blanks of calls that answered; gates `silentWrongMarkRise: 0`, `failedRise: 0` and the synthetic baselines with marks committed by the parent (3558bd2, marks added free via `eval:baseline -- --add-marks <replay>`). Synthetic replay: Qwen 0 wrong marks; DeepSeek 1 silent / 3 right answers shown ✗ and 1 mistake shown ✓, all from misreads. Real set has no expected marks (Lab labels). P3 complete. Open for the parent: T55a H2 (at the PR). **T54 done** (2026-12-12): brief `qa/prompts/review.md`, `npm run review:codex -- [base] [--out qa/reviews/<name>.md] [--prompt-only]` (codex in an empty temp folder, read-only; `codex` on PATH is a broken nvm shim, the script falls back to `~/.local/bin/codex` or `CODEX_BIN`). Three Codex rounds on its own commits (`qa/reviews/T54-codex*.md`, 26 findings: 24 fixed test-first, 2 rejected, table in `docs/qa/verification.md`); the final prompt is screened, and guard.ts key/image matchers (shared with pre-commit) got stricter. Whole-branch prompt 930 KB (default cap 1024 KB). The parent signed T54 H1 (2026-12-12). **T55 done** (2026-12-12): `npm run mutate` (Stryker 10.1.1 run from the repo root with an allow-list sandbox that never copies .env, the child's data folder or qa/runs; TS 7 has no JS API, so no workspace-level runs). verify.ts 94.9 % (gate 85 %), parse.ts 96.7 %, evidence.ts 90.5 %, corrections.ts 93.1 %, commands.ts 63.9 % (proposed T55b). verify:done reconciles evidence with the todo Accept lines (P1 review #2 rest closed). The parent signed T55 H1 and said yes to T55b (open) and to mutate inside verify (**T55c done**: step after test). **T56 done** (H1 signed 2026-12-12): `npm run verify:selftest` (six seeds, all caught). **T56b done** (H1 open): C4 flags a page called anywhere. **T55b done** (H1 open): commands.ts 63.9 → 93.7 %, found and fixed R37 (quoted redirect target).

</details>

- **v0.2 (2026-12-10):** spec `docs/SPEC-v0.2.md` (D27–D34, approved with Q1–Q4 = recommendations), tasks `tasks/todo-v0.2.md` T23–T37 all done. Version 0.2.0 + CHANGELOG. Branch `snowshine0216/speed-up-grade-and` pushed; **PR #2 merged to main 2026-12-10 as 049eacd, tag v0.2.0** (https://github.com/snowshine0216/tutor-app/pull/2). Evidence and review table: `docs/v0.2-verification.md`. Still for the parent: AC2.5 live 聊一聊 help check, AC3.5 real 语文 sheet, restart `npm start` after the merge. Next: in `~/Documents/Repository/tutor-app` run `git pull --ff-only && npm install && npm run build`, then restart `npm start`.

- Goal and accepted scope: 喵老师 v1 web tutor — `docs/SPEC.md` (approved 2026-12-10 with `tasks/plan.md`, `tasks/todo.md`).
- Spec and ticket links: `docs/SPEC.md`, `tasks/plan.md`, `tasks/todo.md` (T1–T17 ticked), vendor docs `docs/vendor/`.
- Integration branch and current commit: `feat/tutor-v1` (from `spec/tutor-v1`); last commit: T9 (see `git log`).
- 2026-12-10 parent-report batch done: D15 grading per blank / no guessing, keep page state across tabs, D16 printable sheet v2, D17 trace page.
- 2026-12-10 later: D18–D19 (skills 移多补少/解决问题, photo-hash worksheet ids, one problem per multi-step question, fuzzy same-question dedupe in 学习情况), print one question per row, T18 done (D20 read-aloud, D21 relay), T19 done (D22 Talk page), T20 done (D23 voice tools).
- Done: v1 backlog (T1–T22). T22: review fixes (D25 request guard, D26 voice/calculator), v0.1.0 + CHANGELOG (historical; merged long since). Its follow-ups moved to v0.6.1: grading latency is F2, Settings/Lab on the iPad is F3.

## Evidence and decisions

- T1 scaffold (`npm run dev` shell, `/api/health`), T2 `shared/src/verify.ts` (49 tests), T3 config + `node:sqlite` store,
  T4 Seeduplex spike (live session OK, tool call `check_homework` fired; frames in
  `backend/src/voice/seeduplex/__fixtures__/spike-session.jsonl`), T5 cost engine (DeepSeek peak, CNY voice; spike turns
  ¥0.10044 / ¥0.15592), T6 brain core, T7/T8 shared OpenAI-compatible adapter.
- T10/T11 Lab: `POST /api/lab/run` (image or fixtureId, parallel, purpose=lab, scored when a fixture), `GET/POST/DELETE /api/lab/fixtures`,
  `GET /api/lab/stats`, `GET /api/brain/models`; Lab page `web/src/pages/Lab.tsx` + `web/src/lab/*`. Page not yet seen in a
  browser (Chrome extension offline); API flow verified live.
- Live Lab runs on the synthetic sheet: effort low — Qwen 19.8 s / $0.00082 (reasoning 637 tok), DeepSeek 16.5 s / $0.0023
  (reasoning 2588 tok, item 4 read with 0.35 confidence → would be confirmed); effort off fixture rerun — Qwen 100% 18.5 s,
  DeepSeek 80% 4.0 s (item 4 blank). Synthetic fixture kept in `backend/data/lab/`.
- T12 Settings: `GET/PUT /api/settings` (zod field errors), `POST /api/settings/ping` (purpose=ping), `settingsBrainFor`
  reads settings per call; page `web/src/pages/Settings.tsx`. T13 Costs: `GET /api/usage/summary?period=today|7d|month`
  (child vs lab/ping spend, by model/purpose/day, per worksheet, budget), `GET /api/usage/recent`; page `web/src/pages/Costs.tsx`.
- 2026-12-10 ping: DeepSeek OK 0.4 s; **Qwen returns 400 "Access denied … account in good standing" (Alibaba overdue-payment
  page)** although Lab runs worked earlier the same day → parent must check the Bailian account; until then grading
  (default Qwen) fails — switch grading to DeepSeek in Settings as a stopgap. RESOLVED: parent topped up; Qwen OK again.
- Verification: `npm test` (shared 53, backend 157, web 19), `npm run typecheck` clean, `npm run build -w @tutor/web` OK.
- Live smoke on synthetic worksheet (`backend/data/spike/worksheet.jpg`, effort off):
  - DeepSeek Flash: 4.2 s, 1150 in / 892 out, $0.0014 (peak). **Misread item 4 ">" as "<" with confidence 0.85.**
  - Qwen 3.8 Flash: 11.6 s, 1560 in / 1027 out, all 5 readings right.
- Accepted decisions: web-first (D1); DeepSeek Flash default, Qwen alt, Claude out of v1 (D2); effort off/low/medium/high
  (D3); Seeduplex voice with function calling (D5); costs stored per native currency, FX setting (D7); budget warning off.
- Seeduplex facts: auth header `X-Api-Key` (DOUBAO_API_KEY); usage at `response.done.response.usage`; user transcript
  deltas are cumulative (replace, don't append) and get revised mid-utterance; tool args are a JSON string.
- Headless Chrome on this Mac cannot open a mic (getUserMedia hangs even with fake-device flags) and its audio clock
  stays at 0 unless launched with `--disable-audio-output`. Browser voice tests inject a mic instead: override
  `navigator.mediaDevices.getUserMedia` (Page.addScriptToEvaluateOnNewDocument) to return a MediaStreamDestination playing q1.wav.
  Extra child lines: `say -v Tingting -o x.aiff "…" && afconvert -f WAVE -d LEI16@16000 -c 1 x.aiff x.wav`; the photo goes in with
  DOM.setFileInputFiles. A voice homework check saves attempts at session end: delete synthetic-sheet rows after a test
  (2026-12-10: 5 rows of worksheet b0a1950f61fdea6d removed, backup `backend/data/backup-2026-12-10-before-t20-test-cleanup.sqlite`).

## Known gaps and questions (need parent)

1. RESOLVED: Qwen defaults to the Beijing endpoint with Beijing prices in CNY from the parent's Bailian console (¥0.8 in / ¥0.1 cached / ¥2.7 out per 1M,
   2026-12-10). Older Qwen ledger rows stay in USD at $0.113 / $0.382 (≈0.4 % high); not rewritten. Qwen is the grading default, DeepSeek the practice default (`backend/src/brain/defaults.ts`).
2. Grading latency: Qwen takes 12–20 s per sheet (DeepSeek off ≈ 4 s). Decide grading effort (off vs low) from real-sheet
   Lab data; the Check page needs a good waiting animation either way.
3. RESOLVED: both providers include reasoning tokens inside completion/output tokens (DeepSeek low: out 3490 incl. 2588
   reasoning), so cost = output tokens × output rate is right; no double counting.

## Resume

- Remaining work in dependency order:
  T21 iPad HTTPS → T22 review + PR.
- Environment facts: `.env` at repo root with DOUBAO_API_KEY, DEEPSEEK_API_KEY, DASHSCOPE_API_KEY (+ optional
  DASHSCOPE_BASE_URL). Node 24, `ve` CLI installed globally. Test assets (git-ignored): `backend/data/spike/{q1,q2}.wav`,
  `worksheet.jpg` (generator script was in the session scratchpad; regenerate with Pillow if lost).
- Brain selection: `settingsBrainFor(db, pick)` in `backend/src/main.ts` (Settings slots, defaults in `brain/defaults.ts`).
- 2026-12-10 fixes after parent report (D12, D13): calculator plausibility guard (`suspect`), raw replies in usage
  `meta.reply`, Practice defaults to the last sheet's mistakes (`check/LastCheck.tsx`, `mistakes[]` in `/api/practice`),
  and App rendered pages by calling them as functions (all page hooks ran inside App) → fixed with `pageFor`.
- Also 2026-12-10 (D14): practice default → DeepSeek low (parent's live setting updated too), drop practice questions
  whose AI answer ≠ calculator, grading cache (`brain/cache.ts`, migration 2, `GET/DELETE /api/cache`, setting
  `cacheGrading` off), Settings re-apply name/language to the header on save (hot).
- D15–D17 (2026-12-10): grade prompt = one item per blank (`part` 算式 with `equation` check, 答 with arith), answers without
  notes, cut-off questions → `skipped` (never guessed); blanks grey ○ 还没写 and excluded from attempts/practice. `useKept`
  (`web/src/keep.tsx`) keeps Check/Practice state across tabs. Practice reply has `tip` (examples calculator-checked,
  `shared/src/tip.ts`); print sheet v2 verified as a 2-page A4 PDF in headless Chrome with an intercepted `/api/practice`.
  Trace page `/parent/trace` (`backend/src/trace/*`, `routes/trace.ts`); route tests now use `testConfig()` (temp dataDir)
  so tests never write into `backend/data`. Not yet verified live: the new grade prompt on the real darts photo (photo
  was not saved before D17 — parent to re-upload; it will then appear in 调用记录 and can be replayed), and the model
  actually returning `tip` (sheet hides the box if absent).
- T18 facts: `backend/src/voice/{types,pacer,persona,relay,speak,speak-cache,usage,fake-provider}.ts`,
  `voice/seeduplex/{provider,fake-server}.ts`, `routes/voice.ts` (`POST /api/speak`, `GET|DELETE /api/speak/cache`, `GET /ws/voice`).
  Live: read-aloud ¥0.09 per ~50-char sentence (cached by text+voice+speed); a conversation turn ≈ ¥0.08, first audio 1.8 s.
  `response.done` arrives 4–5 s after the audio and only while input audio flows → close() keeps silence flowing (max 8 s).
  About ¥0.4 of live debugging turns on 2026-12-10 never reached the ledger (before that fix).
- Exact next command or action: implement T19 (Talk page: AudioWorklet 16 kHz capture → /ws/voice, 24 kHz playback queue,
  drop queue on `speechStarted`, mute, captions, cat animation). Previously: implement T18 per `tasks/todo.md` (Seeduplex relay; also read-aloud via
  `speech_text_buffer.replacement.*` to replace browser TTS — parent dislikes the browser voice).
- Parent asked about the voice (browser TTS sounds bad); offered to pull Doubao read-aloud forward (Seeduplex
  `speech_text_buffer.replacement.append/commit` synthesizes given text); parent chose the original order.
