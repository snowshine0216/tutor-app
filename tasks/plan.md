# Implementation Plan: 喵老师 v1

Spec: `docs/SPEC.md` (decisions D1–D11). Task details, acceptance criteria and verification: `tasks/todo.md`.
Branch: `feat/tutor-v1` (from `spec/tutor-v1`); one scoped commit per task; PR to `main` at the end, merged only with the parent's go-ahead.

## Overview
A web app (iPad Safari + Mac) backed by a local Node/Fastify server. The brain is DeepSeek Flash or Qwen 3.8 Flash,
switchable per task with a thinking-effort level. Voice is Doubao Seeduplex with function calling. A Lab page measures
handwriting reading accuracy per model, and a Costs page tracks every token in USD and CNY.

## Dependency graph
```
shared/verify ─────────────────────────────┐
store + config ─┬─ usage ─┬─ brain ─┬─ grade API ─┬─ Lab ─────────┐
                │         │         │             └─ Check page ──┤
                │         │         └─ practice API ─ Practice ───┤
                │         └─ Costs page                           │
                ├─ settings ─ Settings page                        │
                ├─ memory ─ Dashboard                              │
                └─ voice spike ─ relay ─ Talk page ─ tools ────────┴─ iPad HTTPS ─ review/PR
```

## Phases (tasks in `tasks/todo.md`)

**Phase 0 — Foundation:** T1 scaffold · T2 verify · T3 store + config
→ Checkpoint A: `npm test`, `npm run typecheck`, `npm run dev` shows the empty app shell with the cat.

**Phase 1 — Fail fast on risk:** T4 Seeduplex voice spike (needs `DOUBAO_API_KEY`) · T5 usage + cost engine
→ Checkpoint B: we know the key works with Seeduplex, the real `response.done` usage shape and the function-call
event shape are recorded as fixtures; cost math is tested. **Review with parent** (D6 fallback decision if the spike fails).

**Phase 2 — Brain + Lab:** T6 brain core · T7 DeepSeek adapter · T8 Qwen adapter · T9 grade API · T10 Lab runs · T11 Lab ground truth
→ Checkpoint C: parent runs 2–3 real worksheets through both models in the Lab and saves ground truth. First real spend
(well under ¥1).

**Phase 3 — Parent controls:** T12 Settings · T13 Costs page
→ Checkpoint D: switching model/effort changes the next call, visible in Costs.

**Phase 4 — Child flow:** T14 Check page · T15 Practice · T16 printable sheet · T17 Dashboard + attempts
→ Checkpoint E: full check → practice → print loop on the Mac browser at iPad width.

**Phase 5 — Voice:** T18 voice relay (backend) · T19 Talk page (browser audio) · T20 voice tools · T21 iPad HTTPS + run-through
→ Checkpoint F: all 8 success criteria in SPEC §11 verified on the iPad.

**Release:** T22 code review, simplification pass, PR with changelog.

## Parallelization
Single agent by default. If parallel sessions are used: after Checkpoint B, T7 and T8 (adapters) are independent;
T12/T13 are independent of T14–T17 once T9 exists. Shared files (`store/migrations.ts`, `routes/index.ts`) are
touched one task at a time.

## Risks and mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Key not enabled for Seeduplex, or event shapes differ from the doc | High | T4 runs first in Phase 1; record real frames as fixtures; fallback D6 (O2.0 + keyword intents) |
| Seeduplex needs real-time audio pacing; browser timers drift | Med | Backend re-paces into exact 20 ms packets with a small jitter buffer (pure chunker + timer at the edge) |
| Child's voice too quiet / noisy room (doc gives dBFS bounds) | Med | Browser `getUserMedia` with noise suppression + auto gain; show a mic-level meter on Talk |
| DeepSeek / Qwen JSON drift or vision misreads | Med | zod validation + one retry; Lab measures readings; confirm step before marking; calculator overrides math |
| Qwen thinking parameter names or intl base URL differ from our assumption | Low | T8 confirms from official docs first (source-driven) |
| iPad Safari mic needs HTTPS | Med | `tailscale serve` (D10); T21 documents the URL |
| Voice cost higher than expected (audio out ¥300 / 1M tokens) | Low–Med | per-turn usage rows from day one; optional monthly warning (off by default) |
| `node:sqlite` API changes across Node versions | Low | `engines: node >=24`; thin wrapper in `store/db.ts` |

## Open questions
- Q7 Seeduplex enabled for the key? (answered by T4)
