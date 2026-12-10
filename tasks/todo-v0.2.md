# Tasks: 喵老师 v0.2 (spec `docs/SPEC-v0.2.md`, plan `tasks/plan-v0.2.md`)

## Phase A — Faster grading (R1)
- [x] **T23 Compact grade prompt + baseline** (M)
  - Remove explain/hint fields from `gradePrompt` (rules unchanged otherwise); parse tolerates both shapes; record
    baseline + after timings on 5 real trace photos (replay, Qwen low) and Lab fixture accuracy.
  - Accept: AC1.1, AC1.5 (numbers in `docs/v0.2-verification.md`).
  - Verify: `npm test -w backend`; live script (approved spend only).
  - Files: `backend/src/brain/{prompts,parse}.ts(+tests)`, `backend/scripts/grade-timing.ts`, `docs/v0.2-verification.md`.
- [x] **T24 `/api/explain`** (M)
  - `explainPrompt` (D19 rules moved here, zh always, en only for English), `brain/explain.ts`, route, purpose `explain`.
  - Accept: AC1.2. Verify: `npm test -w backend`. Files: `backend/src/brain/{prompts,explain}.ts(+tests)`, `backend/src/routes/explain.ts(+test)`, `backend/src/server.ts`.
- [x] **T25 Check page: background explanations** (S)
  - Start explain when readings arrive; merge by index; on-demand for edited items; failure note.
  - Accept: AC1.3. Verify: `npm test -w web`; browser at iPad width with a stubbed API. Files: `web/src/pages/Check.tsx`, `web/src/check/{view,Items}.ts(x)`, `web/src/api.ts`.

## Phase B — Listen button (R4)
- [x] **T26 Read-aloud state + ListenButton** (S)
  - Reader emits `loading/playing/idle` per key; tutor context exposes it; `ListenButton` (spinner, disabled) used on Check.
  - Accept: AC4.1, AC4.2. Verify: `npm test -w web`. Files: `web/src/voice/{reader,playback}.ts(+test)`, `web/src/tutor.tsx`, `web/src/components/ListenButton.tsx(+test)`, `web/src/check/Items.tsx`.

## Phase C — Help questions on 聊一聊 (R2)
- [x] **T27 `isHelpQuestion` + persona + record_attempt guard** (S)
  - Accept: AC2.1–AC2.3. Verify: `npm test`. Files: `shared/src/help.ts(+test)`, `backend/src/voice/{persona.ts,tools/specs.ts,tools/runner.ts}(+tests)`.
- [x] **T28 `show_writing` tool + Strokes view** (M) — needs Q1
  - Tool spec + runner + Talk panel; `Strokes` component (hanzi-writer or fallback), English word view.
  - Accept: AC2.4. Verify: `npm test`; browser. Files: `backend/src/voice/tools/{specs,runner}.ts(+tests)`, `web/src/talk/ToolPanels.tsx`, `web/src/components/Strokes.tsx`, `web/package.json`.
- [x] **T29 Voice verdicts carry explanations** (S)
  - Relay starts explain after `check_homework`; `confirmReading` verdict adds `explain/hint` when present.
  - Accept: AC1.4. Verify: `npm test -w backend`. Files: `backend/src/voice/tools/{runner,sheet}.ts(+tests)`, `backend/src/routes/voice.ts`.

## Phase D — 语文 (R3)
- [x] **T30 Shared pinyin + chinese subject** (M)
  - `samePinyin`, `splitPinyin`, `toneMarkPosition`; `Subject` gains `chinese`; skills; zod enums; i18n labels.
  - Accept: AC3.2, AC3.3. Verify: `npm test`, `npm run typecheck`. Files: `shared/src/{pinyin,types,skills,index}.ts(+tests)`, backend/web enums.
- [x] **T31 语文 grading** (S)
  - Grade prompt chinese rules (pinyin with tone marks, characters, 组词); re-mark of edited chinese items with `samePinyin`; explain prompt teaches structure / pinyin.
  - Accept: AC3.1 (backend), AC3.5 live. Files: `backend/src/brain/prompts.ts(+test)`, `shared/src/verify.ts` or `web/src/check/view.ts`, `backend/src/voice/tools/sheet.ts`.
- [x] **T32 Check page 语文 + 怎么写 / 怎么拼** (M)
  - Subject button, `PinyinBreakdown`, `Strokes` on items, ListenButton for 怎么拼. (Practice 语文 only if Q3 = yes.)
  - Accept: AC3.1, AC3.4. Verify: `npm test -w web`; browser. Files: `web/src/pages/Check.tsx`, `web/src/check/Items.tsx`, `web/src/components/PinyinBreakdown.tsx`, `web/src/i18n.ts`.

## Phase E — Parent lists (R5)
- [x] **T33 Ledger query + facets** (S)
  - `usage/calls.ts` (pure where-builder + query), `GET /api/usage/calls`, `GET /api/usage/facets`.
  - Accept: AC5.1. Verify: `npm test -w backend`. Files: `backend/src/usage/calls.ts(+test)`, `backend/src/routes/usage.ts(+test)`.
- [x] **T34 费用 + 调用记录 lists** (M)
  - Shared `Filters` + `Pager` components, URL state; Costs "调用明细" and Trace list use them (replace "更早的记录").
  - Accept: AC5.3. Verify: `npm test -w web`; browser. Files: `web/src/components/{Filters,Pager}.tsx`, `web/src/list/query.ts(+test)`, `web/src/pages/{Costs,Trace}.tsx`, `web/src/api.ts`.
- [x] **T35 Attempts history** (S)
  - `memory/history.ts` (pure filter + page over de-duplicated attempts), `GET /api/attempts`, summary accepts from/to/subject.
  - Accept: AC5.2. Files: `backend/src/memory/history.ts(+test)`, `backend/src/routes/memory.ts(+test)`.
- [x] **T36 学习情况 list** (S)
  - 答题记录 list with filters + pager (per Q4). Accept: AC5.3. Files: `web/src/pages/Dashboard.tsx`, `web/src/api.ts`.

## Release
- [x] **T37 Verify + review + PR** (PR #2, open; not merged) — spec §8 checklist in `docs/v0.2-verification.md`, `code-review-and-quality`, CHANGELOG 0.2.0, push, PR; merge only on the parent's go-ahead.
