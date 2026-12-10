# 喵老师 — AI homework tutor (family app)

A patient, playful AI tutor for one 7-year-old in Grade 1 (Chinese 人教版 curriculum), covering Math and English.
It sees her paper worksheet, checks it, teaches by voice, and makes practice questions (easy → hard) that are
both interactive and printable. Family use only, never published to the App Store.

## Non-negotiables
- Default language is Simplified Chinese. Math is taught in Chinese. English lessons are taught in English,
  switching to Chinese only when she is stuck (asks, or gets the same question wrong twice).
- Never mark an answer wrong without first confirming the reading ("我看到你写的是 7，对吗？").
- Arithmetic and >/</= answers are always re-checked by deterministic code (see `reference/prototype.html`,
  functions `evalExpr`, `toNum`, `truthOf`, `verify`). The AI model's verdict never overrides the calculator.
- API keys live only in the backend's `.env`. Never in the app, never in git, never printed in logs.
- Tone: warm, encouraging, short sentences. Never scold. Guide step by step instead of giving the answer at once.
- Parent is nearby; no daily time limit by default (setting exists, off).
- The cat tutor is an original character (orange kitten with a pencil). Do not use any existing cartoon character.

## Architecture: four roles

| Role | Job | Default | Swappable to |
|---|---|---|---|
| Ears + mouth | Real-time, interruptible voice conversation | Doubao realtime voice 3.0 (Seeduplex, function calling) | Qwen-Omni-Realtime (Singapore) |
| Eyes + brain | Read worksheet photos, mark, explain, generate practice | Grading: Qwen 3.8 Flash `qwen3.8-flash` (Beijing endpoint); practice: DeepSeek Flash `deepseek-flash` | Either model per slot (switch in Settings) |
| Calculator | Verify every math answer | Code in `shared/src/verify.ts` | — |
| Memory | Attempts, skills mastery, learner summary | SQLite in backend | — |

How they connect: the voice model is given tools. When she says "帮我看看作业", the voice model calls
`check_homework` → the app takes a photo → backend sends it to the brain model → structured JSON →
calculator verifies → result goes back to the voice model as the tool result, and it explains out loud
while the screen shows the marked worksheet.

Voice-model tools:
- `check_homework()`: ask the app for a photo, grade it, return the items (confirm readings first)
- `make_practice(skill, from_mistake?)`: six questions, levels 1–6
- `get_learner_summary()`: weak skills, recent mistakes, what to review first
- `record_attempt(...)`: save a result

## Repository layout
Decisions and full detail: `docs/SPEC.md`; tasks: `tasks/plan.md`, `tasks/todo.md`.
v1 is a **web app** (iPad Safari + Mac) served by the backend; SwiftUI is a later milestone on the same API.
```
tutor-app/
  CLAUDE.md
  .env.example          # copy to .env and fill in yourself; .env is git-ignored
  shared/src/           # verify.ts (calculator, ported from the prototype), shared types, skills
  backend/src/          # Node 24 + TypeScript + Fastify, node:sqlite
    brain/              # DeepSeek / Qwen adapters, effort mapping, prompts, grade, practice
    voice/              # Seeduplex client + relay, persona, tools
    usage/ lab/ memory/ settings/ store/ routes/
  backend/data/         # git-ignored: SQLite DB, Lab photos (the child's handwriting never enters git)
  web/src/              # Vite + React: Check, Practice, Talk; parent Dashboard, Settings, Lab, Costs
  docs/                 # SPEC.md, vendor/ (Doubao API docs)
  reference/prototype.html  # the working web prototype: UI flow, prompts, verifier, sample data
```

## Commands
`npm run dev` (backend :8787 + web :5173) · `npm test` · `npm run typecheck` · `npm run build && npm start` ·
`npm run voice:spike -- file.wav` · `LIVE=1 npm run test:live -- deepseek|qwen` (costs money, ask first).

## Milestones (v1 = web app; task-level detail in `tasks/todo.md`)
1. **Foundation**: monorepo, calculator (`verify`: 8+5, 15-9 blanks, 9 ○ 6+4, 十三), SQLite, config.
2. **Voice spike**: Seeduplex round trip from the terminal, real event shapes recorded.
3. **Brain + Lab**: DeepSeek / Qwen adapters, `/api/grade`, handwriting Lab with ground truth and accuracy.
4. **Parent controls**: Settings (model, effort, voice) and Costs (tokens, ¥ and $).
5. **Child flow**: Check, Practice, printable sheet, Dashboard.
6. **Voice**: relay, Talk page, tools (`check_homework`, `make_practice`, `get_learner_summary`, `record_attempt`), iPad over HTTPS.
7. Later: SwiftUI app on the same API; Qwen-Omni voice bake-off.

## Working rules for Claude Code
- Read `reference/prototype.html` before writing prompts or the verifier; port, don't reinvent.
- Keep the voice layer behind one interface so Doubao and Qwen are interchangeable.
- Provider docs come first: Doubao Seeduplex docs are saved in `docs/vendor/`; for DeepSeek / Qwen read the official
  docs before coding an adapter. Never ask for or handle the keys themselves.
- Read secrets with `process.env` from `.env` only. If a key is missing, fail with a clear message naming the variable.
- Small, testable steps; run tests after each change.
