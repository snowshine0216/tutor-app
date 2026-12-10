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
| Ears + mouth | Real-time, interruptible voice conversation | Doubao realtime voice (Seeduplex) | Qwen-Omni-Realtime (Singapore) |
| Eyes + brain | Read worksheet photos, mark, explain, generate practice | Claude Sonnet 5.5 (vision) | Qwen-VL / Doubao Seed |
| Calculator | Verify every math answer | Code in `backend/src/verify.ts` | — |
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

## Repository layout (target)
```
tutor-app/
  CLAUDE.md
  .env.example          # copy to .env and fill in yourself; .env is git-ignored
  backend/              # Node + TypeScript (Fastify). Runs on the Mac first, can move to a small server later
    src/server.ts       # HTTP + WebSocket
    src/voice/doubao.ts # relay: app audio <-> Doubao realtime, injects persona prompt + tools
    src/voice/qwen.ts   # same interface, Qwen-Omni-Realtime
    src/brain/claude.ts # grade(photo), explain(item), practice(skill)
    src/verify.ts       # ported from reference/prototype.html
    src/memory.ts       # SQLite: attempts, settings, learner summary
    src/prompts/        # grading + practice prompts (start from the prototype's)
  app/                  # SwiftUI multiplatform: iPhone, iPad, macOS
    Camera (VisionKit document scanner), mic streaming, animated cat, worksheet view,
    practice (tap / Apple Pencil / voice), printable PDF, parent dashboard, settings
  reference/prototype.html  # the working web prototype: UI flow, prompts, verifier, sample data
```

## Milestones
1. **Voice test harness (terminal)**: `backend` relays the Mac's mic to Doubao and plays replies.
   Persona prompt + the four tools stubbed. Goal: she can chat with the cat in Chinese and English.
2. **Brain + calculator**: `/grade` and `/practice` endpoints using the prototype's prompts and verifier;
   unit tests for `verify.ts` (8+5, 15-9 blanks, 9 ○ 6+4, Chinese numerals 十三).
3. **Wire tools**: voice model calls `check_homework` / `make_practice`; results spoken back.
4. **SwiftUI app**: camera on the iPad stand, live voice, worksheet marking view, practice, PDF printing.
5. **Memory + parent dashboard**: SQLite attempts, accuracy by skill, common mistakes, settings.
6. **Voice bake-off**: same 10 real worksheets through Doubao and Qwen; she picks her favourite.

## Working rules for Claude Code
- Read `reference/prototype.html` before writing prompts or the verifier; port, don't reinvent.
- Keep the voice layer behind one interface so Doubao and Qwen are interchangeable.
- Before integrating a provider, ask the user to paste the provider's API doc text (never the key).
  Doubao doc to request: 端到端实时语音大模型API接入文档 (Volcano Engine, Doubao realtime voice 3.0 / Seeduplex).
- Read secrets with `process.env` from `.env` only. If a key is missing, fail with a clear message naming the variable.
- Small, testable steps; run tests after each change.
