# Tasks — 喵老师 v1

Spec: `docs/SPEC.md` · Plan: `tasks/plan.md`. Every task: TDD (failing test first), `npm test` + `npm run typecheck`
green, one scoped commit. "Manual" checks run in the browser at iPad width (1024×768) unless noted.

## Phase 0 — Foundation

- [x] **T1 Scaffold the monorepo** (M)
  - Root `package.json` with workspaces `shared`, `backend`, `web`; strict TS configs; Vitest; `npm run dev|test|typecheck|build|start`.
  - Backend: Fastify on :8787 with `GET /api/health`; serves the web build in `start` mode.
  - Web: Vite + React app shell — sunflower header, cat SVG component (ported from prototype, blink/talk/think states), tabs
    Check / Practice / Talk / Parent (Dashboard, Settings, Lab, Costs) as placeholders; prototype CSS tokens incl. dark mode.
  - Update `CLAUDE.md` (web-first, DeepSeek default, Seeduplex) and `.gitignore` (`backend/data/`, `dist/`).
  - Accept: `npm run dev` shows the shell with the animated cat; `/api/health` returns `{ok:true}`; `npm test` runs (1 smoke test per workspace).
  - Verify: `npm test && npm run typecheck && npm run build`; manual load of `http://localhost:5173`.
  - Files: `package.json`, `{shared,backend,web}/package.json`, `tsconfig*.json`, `backend/src/server.ts`, `web/src/{main,App}.tsx`, `web/src/components/Cat.tsx`, `web/src/styles.css`, `CLAUDE.md`.
  - Deps: none.

- [x] **T2 Port the calculator to `shared/verify`** (S)
  - Port `evalExpr`, `toNum`, `normCmp`, `norm`, `truthOf`, `verify`, `rightAnswer`, `fixItem` as pure functions (no argument mutation — `verify` returns a new item).
  - Accept: tests cover 8+5, 15−9 with blanks (`8+□=13` → expr `13-8`), `9 ○ 6+4` → `<`, 十三 / 二十 / 一百零五, ＞＜＝ and 大于/小于, garbage expr → null, AI says correct but calculator disagrees → `calcFixed`, blank answer → `error_type: blank`, every prototype `SAMPLE_CHECK` / `SAMPLE_PRAC` item.
  - Verify: `npm test -w shared`.
  - Files: `shared/src/verify.ts`, `shared/src/verify.test.ts`, `shared/src/types.ts`, `shared/src/skills.ts`.
  - Deps: T1.

- [x] **T3 Store + config** (S)
  - `config.ts`: load `.env`, expose `providers: {deepseek, qwen, doubao}` availability; a missing key yields a message naming the variable, never a crash; keys never logged.
  - `store/db.ts` (`node:sqlite` wrapper) + `migrations.ts`: tables `settings`, `attempts`, `usage`, `lab_fixtures`, `lab_runs`, `schema_version`.
  - Accept: migrations idempotent on in-memory DB; config tests for present/missing keys; `GET /api/health` lists provider availability (booleans only).
  - Verify: `npm test -w backend`.
  - Files: `backend/src/config.ts(+test)`, `backend/src/store/{db,migrations}.ts(+test)`, `backend/src/server.ts`.
  - Deps: T1.

### Checkpoint A — foundation green; shell visible.

## Phase 1 — Fail fast on risk

- [x] **T4 Seeduplex voice spike** (M, highest risk) — needs `DOUBAO_API_KEY` in `.env`
  - `voice/seeduplex/events.ts` (pure): builders for `session.create`, `session.update` (tools), `input_audio_buffer.append`, mute/unmute, `conversation.item.create` (tool result), `response.cancel`, `session.close`; a parser that turns server frames into a typed union with an `unknown` case.
  - `voice/seeduplex/client.ts` (I/O): `ws` connect with `X-Api-Key`, log `X-Tt-Logid`, graceful close.
  - `scripts/voice-spike.ts`: stream a 16 kHz WAV (a short recorded question, e.g. "一加一等于几？") at real-time pace, save the reply as WAV, declare one dummy tool and trigger it, print every event type, write raw frames (audio redacted) to `backend/src/voice/seeduplex/__fixtures__/`.
  - Accept: a spoken reply comes back and plays; recorded fixtures include `response.done` usage and `response.function_call_arguments.done`; parser tests pass against them.
  - Verify: `npm test -w backend`; `npm run voice:spike -- sample.wav` (one live session, a few fen).
  - Files: `backend/src/voice/seeduplex/{events,client}.ts(+test)`, `backend/scripts/voice-spike.ts`, fixtures.
  - Deps: T3. **If the key is rejected or the model is not enabled → stop, report, decide D6 with the parent.**

- [x] **T5 Usage + cost engine** (M)
  - `prices.ts` (USD brain incl. DeepSeek peak/off-peak/cache hit; CNY voice per token type; source + date per row).
  - `cost.ts` (pure): `isDeepseekPeak(utcDate)`, `brainCost(usage, model, at)`, `voiceCost(voiceUsage)`, `toBoth(amount, currency, fx)`.
  - `ledger.ts`: `recordUsage(row)`, aggregates (period totals, by model, by purpose, by day, per worksheet, per voice minute).
  - Accept: peak boundaries (Mon 00:59 / 01:00 / 03:59 / 04:00 / 06:00 / 10:00 UTC, Sat 02:00 = off-peak); hand-computed rows match to ¥0.0001; aggregates equal row sums.
  - Verify: `npm test -w backend`.
  - Files: `backend/src/usage/{prices,cost,ledger}.ts(+tests)`.
  - Deps: T3, T4 (voice usage shape).

### Checkpoint B — review with parent: spike result, real event shapes, cost math.

## Phase 2 — Brain + Lab

- [x] **T6 Brain core** (M)
  - `types.ts` (`BrainProvider`: `complete({system, user, images?, json:true, effort}) → {text, usage, latencyMs}`), `effort.ts` (pure mapping table, SPEC D3), `prompts.ts` (port `gradePrompt`, `pracPrompt`, regrade prompt, `CHECK_SPEC`, skills), `parse.ts` (tolerant JSON extraction + zod schemas for grade / practice / regrade).
  - Accept: effort table tests for both providers; parse tests for clean JSON, JSON in prose, truncated JSON → error, wrong field types → error.
  - Verify: `npm test -w backend`.
  - Files: `backend/src/brain/{types,effort,prompts,parse}.ts(+tests)`.
  - Deps: T2.

- [x] **T7 DeepSeek adapter** (M)
  - `openai` SDK, `baseURL https://api.deepseek.com`, model `deepseek-flash`, image content parts, `response_format: json_object`, thinking params via request body, usage incl. cache hit/miss → `usage` row.
  - Confirm image content-part format and usage field names from the official DeepSeek docs before coding (source-driven).
  - Accept: request-building and usage-extraction tests on recorded responses; one live smoke call returns valid JSON for a tiny image.
  - Verify: `npm test -w backend`; `LIVE=1 npm run test:live -- deepseek` (one call).
  - Files: `backend/src/brain/providers/deepseek.ts(+test)`, fixtures, `backend/src/brain/registry.ts`.
  - Deps: T5, T6.

- [x] **T8 Qwen adapter** (M)
  - Confirm from official Model Studio docs: intl compatible-mode base URL, `enable_thinking` / `thinking_budget`, image input format, usage fields.
  - Same shape as T7, model `qwen3.8-flash`.
  - Accept / Verify: as T7 with `-- qwen`.
  - Files: `backend/src/brain/providers/qwen.ts(+test)`, fixtures, `registry.ts`.
  - Deps: T5, T6.

- [x] **T9 Grade + regrade API** (M)
  - `grade.ts`: photo → provider → parse → `verify` each item → result with `calcFixed` flags; logs usage with a worksheet id. `regrade.ts` for corrected non-math readings.
  - `POST /api/grade` (multipart photo + subject), `POST /api/regrade`.
  - Accept: route tests with a fake provider: calculator overrides a wrong AI verdict; invalid JSON → one retry → friendly error; usage row written per call.
  - Verify: `npm test -w backend`.
  - Files: `backend/src/brain/grade.ts(+test)`, `backend/src/routes/grade.ts(+test)`.
  - Deps: T7 (T8 optional).

- [x] **T10 Lab: side-by-side runs** (M) — API verified live 2026-12-10 (synthetic sheet, both models, item 4 flagged); page not yet seen in a browser (extension offline)
  - `POST /api/lab/run` (photo + list of `{model, effort}`) runs in parallel, `purpose=lab`; Lab page: upload, choose models/efforts, columns with items, confidence, latency, tokens, cost; disagreements highlighted.
  - Accept: route test with two fake providers; manual run on a real worksheet with both models.
  - Verify: `npm test`; manual Lab run.
  - Files: `backend/src/lab/run.ts(+test)`, `backend/src/routes/lab.ts`, `web/src/pages/Lab.tsx`, `web/src/api.ts`.
  - Deps: T9.

- [x] **T11 Lab: ground truth + accuracy** (M) — verified via API 2026-12-10: synthetic fixture saved, rerun scored Qwen off 100%, DeepSeek off 80%
  - Save fixture (photo + typed true answers) to `backend/data/lab/`; `score.ts` (pure, normalized exact match per item); runs on fixtures store accuracy; aggregate table model × effort → accuracy, avg latency, avg cost.
  - Accept: score tests (item count mismatch, normalization of 十三/13, spacing, punctuation); manual: save 1 fixture, rerun, see accuracy.
  - Verify: `npm test`; manual.
  - Files: `backend/src/lab/{score,fixtures}.ts(+tests)`, `backend/src/routes/lab.ts`, `web/src/pages/Lab.tsx`.
  - Deps: T10.

### Checkpoint C — parent runs 2–3 real worksheets in the Lab and saves ground truth.

## Phase 3 — Parent controls

- [x] **T12 Settings** (M) — API verified live 2026-12-10 (validation, save, DeepSeek ping 0.4 s); Qwen ping blocked by Alibaba account standing; page not browser-checked
  - zod schema + defaults (SPEC §4.3), `GET/PUT /api/settings`, registry reads the grading/practice slot on every call; "test model" ping (`purpose=ping`); Settings page incl. curated voice list, speed, FX rate, budget (0 = off); unavailable providers greyed with the env var name.
  - Accept: invalid values rejected with field errors; changing grading model changes the next `/api/grade` provider (route test).
  - Verify: `npm test`; manual.
  - Files: `backend/src/settings/{schema,repo}.ts(+tests)`, `backend/src/routes/settings.ts`, `web/src/pages/Settings.tsx`.
  - Deps: T9.

- [x] **T13 Costs page** (M) — API totals = DB row sums on the live DB; 4 rows hand-checked to 1e-9 (all off-peak; peak covered by unit tests); per-voice-minute deferred to T18 (no voice sessions logged yet); page not browser-checked
  - `GET /api/usage/summary?period=` and `/api/usage/recent`; page: today / 7 d / month in ¥ and $, by model, by purpose, per worksheet, per voice minute, daily bars, recent-calls table, lab spend separated; budget banner when set and exceeded.
  - Accept: API totals equal row sums (test); manual check against 4 hand-computed rows (SPEC §11.6).
  - Verify: `npm test`; manual.
  - Files: `backend/src/routes/usage.ts(+test)`, `web/src/pages/Costs.tsx`, `web/src/components/Bars.tsx`.
  - Deps: T5, T12.

### Checkpoint D — settings drive calls; costs visible and correct.

## Phase 4 — Child flow

- [x] **T14 Check page** (M) — grade + regrade verified live via API (Qwen low, 5/5, item 3 at 0.7 → yellow); saving attempts after confirmation lands with T17; page not browser-checked
  - Photo pick/capture + shrink, subject toggle, "reading…" state (cat thinks), confirm step (yellow < 0.75, editable), regrade, results with stamp, explanations (browser speech for now), "练一练" link.
  - Accept: pure view helpers tested (confidence classes, score text); manual end-to-end with a real worksheet.
  - Verify: `npm test`; manual.
  - Files: `web/src/pages/Check.tsx`, `web/src/check/{view,shrink}.ts(+test)`, `web/src/i18n.ts`.
  - Deps: T9.

- [x] **T15 Practice** (M) — live set from a mistake verified via API (6 levels, calculator answers, 凑十 hints); saving attempts lands with T17; page not browser-checked
  - `POST /api/practice` (skill or mistake → 6 items via `fixItem`); page: levels, tap/type answers, instant check by `shared/verify`, hint after 1st miss, answer after 2nd, praise, skill picker.
  - Accept: route test (fixItem forces calculator answers, < 3 items → error); manual set of 6.
  - Verify: `npm test`; manual.
  - Files: `backend/src/brain/practice.ts(+test)`, `backend/src/routes/practice.ts`, `web/src/pages/Practice.tsx`.
  - Deps: T9.

- [x] **T16 Printable practice sheet** (S) — print CSS verified with headless Chrome → 2-page A4 PDF (questions, answer key), app root hidden; in-app print button not browser-checked
  - Print stylesheet + print view: A4, name / date / score, questions with answer lines or choices, answer key on a new page.
  - Accept: browser print preview shows 2 clean pages; tested helper builds the sheet model.
  - Verify: manual print preview → PDF.
  - Files: `web/src/practice/sheet.ts(+test)`, `web/src/pages/PrintSheet.tsx`, `web/src/print.css`.
  - Deps: T15.

- [x] **T17 Attempts + parent Dashboard** (M) — API verified on a throwaway DB (3 attempts → summary); page not browser-checked
  - `memory/attempts.ts` (save after confirm / practice answer), `memory/summary.ts` (pure: KPIs, accuracy by skill, error types, recent mistakes, weakest-first); `GET /api/summary`; Dashboard page ported from prototype.
  - Accept: summary tests with seeded attempts; manual check after a graded worksheet.
  - Verify: `npm test`; manual.
  - Files: `backend/src/memory/{attempts,summary}.ts(+tests)`, `backend/src/routes/memory.ts`, `web/src/pages/Dashboard.tsx`.
  - Deps: T14, T15.

### Checkpoint E — check → practice → print → dashboard works end to end.

## Phase 5 — Voice

- [x] **T18 Voice relay (backend)** (M) — fake-server tests (pacing, mute, close handshake, 5xx reconnect, usage, late response.done); live: q1.wav → relay → Doubao, reply in 1.8 s, ¥0.078 row; plus Doubao read-aloud `/api/speak` (D20)
  - `VoiceProvider` interface; `/ws/voice` endpoint: browser PCM in → re-paced 20 ms `input_audio_buffer.append`; Seeduplex audio/text/ASR events out; persona + voice + speed from settings in `session.create`; mute/unmute; `session.close` handshake; 5xx → reconnect; usage rows per `response.done`.
  - Accept: tests with a fake Seeduplex server (ws) replaying T4 fixtures: pacing, close handshake, usage recorded, interrupt forwarded.
  - Verify: `npm test -w backend`.
  - Files: `backend/src/voice/{types,persona,relay}.ts(+tests)`, `backend/src/voice/pacer.ts(+test)`, `backend/src/routes/voice.ts`.
  - Deps: T4, T5, T12.

- [x] **T19 Talk page (browser audio)** (M) — done 2026-12-10 (D22); manual real-mic Chinese + English chat on the Mac still for the parent
  - AudioWorklet capture → 16 kHz int16 20 ms frames; 24 kHz PCM playback queue; drop queue on transcription-started (barge-in); mic level meter; mute button; cat talk animation driven by playback; live captions (ASR + reply text).
  - Accept: pure resampler/framer tests; manual Chinese and English chat on the Mac.
  - Verify: `npm test -w web`; manual.
  - Files: `web/src/audio/{capture-worklet,resample,player}.ts(+tests)`, `web/src/pages/Talk.tsx`.
  - Deps: T18.

- [x] **T20 Voice tools** (M) — done 2026-12-10 (D23); parent still to try “帮我看看作业” with a real sheet and mic
  - Declare `check_homework`, `make_practice`, `get_learner_summary`, `record_attempt`; handle `response.function_call_arguments.done` (parallel items, one combined reply by `call_id`); `check_homework` asks the page for a photo, runs grade, returns low-confidence readings first; on-screen marked worksheet / practice set; explanations spoken via the open session.
  - Accept: tool-dispatch tests with recorded FC fixtures (unknown tool → error result, not a crash); manual "帮我看看作业" flow.
  - Verify: `npm test`; manual.
  - Files: `backend/src/voice/tools.ts(+test)`, `backend/src/voice/relay.ts`, `web/src/pages/Talk.tsx`.
  - Deps: T17, T19.

- [x] **T21 iPad HTTPS + run-through** (S) — done 2026-12-10 (D24: HOST=127.0.0.1, `tailscale serve`, README “Use on the iPad”). `docs/v1-verification.md`: 1, 6, 8 verified on the Mac; 2–5, 7 by the parent on the iPad. iPad fixes: photo library button, photo entry on 聊一聊. Follow-up: grading 20–35 s vs the 20 s target
  - `tailscale serve --bg 8787`; `npm start` production build; README section "Use on the iPad"; full run of SPEC §11 on the iPad.
  - Accept: all 8 success criteria checked and noted in `docs/v1-verification.md` with evidence (screens, cost rows).
  - Verify: manual on iPad.
  - Files: `README.md`, `docs/v1-verification.md`.
  - Deps: T13, T16, T20.

### Checkpoint F — SPEC §11 verified on the iPad. ✅ 2026-12-10 (parent run; see `docs/v1-verification.md`)

## Release

- [x] **T22 Review + PR** — done 2026-12-10: three-way review (voice / backend core / web), 8/8 mutations caught, fixes D25 (request guard) and D26 (voice + calculator review fixes); v0.1.0 + CHANGELOG; PR open, merge waits for the parent — `code-review-and-quality`, simplification pass, `git-workflow-and-versioning` (v0.1.0, CHANGELOG), push branch, open PR; merge only on the parent's go-ahead.
