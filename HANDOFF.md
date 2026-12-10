# Handoff

## Active work

- Goal and accepted scope: 喵老师 v1 web tutor — `docs/SPEC.md` (approved 2026-12-10 with `tasks/plan.md`, `tasks/todo.md`).
- Spec and ticket links: `docs/SPEC.md`, `tasks/plan.md`, `tasks/todo.md` (T1–T9 ticked), vendor docs `docs/vendor/`.
- Integration branch and current commit: `feat/tutor-v1` (from `spec/tutor-v1`); last commit: T9 (see `git log`).
- Ready: T10 Lab runs (T9 grade/regrade API done: `POST /api/grade`, `POST /api/regrade`). Blocked: none. Owner: Claude (single agent, no worktrees).

## Evidence and decisions

- T1 scaffold (`npm run dev` shell, `/api/health`), T2 `shared/src/verify.ts` (49 tests), T3 config + `node:sqlite` store,
  T4 Seeduplex spike (live session OK, tool call `check_homework` fired; frames in
  `backend/src/voice/seeduplex/__fixtures__/spike-session.jsonl`), T5 cost engine (DeepSeek peak, CNY voice; spike turns
  ¥0.10044 / ¥0.15592), T6 brain core, T7/T8 shared OpenAI-compatible adapter.
- Verification: `npm test` (backend 97, shared 49, web 2 passing), `npm run typecheck` clean, as of `aabe5a5`.
- Live smoke on synthetic worksheet (`backend/data/spike/worksheet.jpg`, effort off):
  - DeepSeek Flash: 4.2 s, 1150 in / 892 out, $0.0014 (peak). **Misread item 4 ">" as "<" with confidence 0.85.**
  - Qwen 3.8 Flash: 11.6 s, 1560 in / 1027 out, all 5 readings right.
- Accepted decisions: web-first (D1); DeepSeek Flash default, Qwen alt, Claude out of v1 (D2); effort off/low/medium/high
  (D3); Seeduplex voice with function calling (D5); costs stored per native currency, FX setting (D7); budget warning off.
- Seeduplex facts: auth header `X-Api-Key` (DOUBAO_API_KEY); usage at `response.done.response.usage`; user transcript
  deltas are cumulative (replace, don't append); tool args are a JSON string.

## Known gaps and questions (need parent)

1. **DashScope key is China mainland (Beijing)**: 401 on the intl endpoint, 200 on `https://dashscope.aliyuncs.com/compatible-mode/v1`.
   Choice: keep Beijing (add `DASHSCOPE_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1` to `.env`, price row
   must switch to Beijing pricing) or create a Singapore key. Beijing row on the pricing page: $0.113 in / $0.382 out per 1M (page prints $ for every region; parent to confirm currency in console).
2. DeepSeek's ">"/"<" misread at 0.85 confidence suggests raising the confirm threshold for compare items or defaulting
   grading effort higher — decide after Lab data (T10/T11).
3. Unknown whether DeepSeek `completion_tokens` includes reasoning tokens — check a Lab run at effort low.

## Resume

- Remaining work in dependency order: T10 Lab runs → T11 Lab ground truth → T12 Settings →
  T13 Costs → T14 Check → T15 Practice → T16 print → T17 Dashboard → T18 voice relay → T19 Talk page → T20 voice tools →
  T21 iPad HTTPS → T22 review + PR.
- Environment facts: `.env` at repo root with DOUBAO_API_KEY, DEEPSEEK_API_KEY, DASHSCOPE_API_KEY (+ optional
  DASHSCOPE_BASE_URL). Node 24, `ve` CLI installed globally. Test assets (git-ignored): `backend/data/spike/{q1,q2}.wav`,
  `worksheet.jpg` (generator script was in the session scratchpad; regenerate with Pillow if lost).
- Brain selection lives in `backend/src/main.ts` `brainFor` (DeepSeek, effort low/off) until T12 Settings replaces it.
- Exact next command or action: implement T10 per `tasks/todo.md` (start with `backend/src/lab/run.test.ts`).
