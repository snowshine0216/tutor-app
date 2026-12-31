# Implementation Plan: Teaching Talk Traces in Phoenix (T175)

Source spec: [SPEC-teach-phoenix-trace.md](../docs/SPEC-teach-phoenix-trace.md)
Task checklist: [todo-teach-phoenix-trace.md](todo-teach-phoenix-trace.md)

## Overview

Ensure every turn of a live Teaching Talk in `检查作业` exports complete, groupable traces to Phoenix: attach recognized child transcripts to `teach-asr` rows, unify `session.id` (`usage.ref`) across `teach-asr`, `teach-read`, and `teach-speak`, and attach `metadata.worksheetId` to in-session spans so each Phoenix session links cleanly back to its pre-session `teach-plan`. Diary dictation (`POST /api/dictation`) remains text-redacted.

## Architecture Decisions

1. **Reuse `makeTurnBuffer` + `voiceRow` for `teach-asr`:** Buffer accepted non-empty final transcripts (`<= 500` chars) in `backend/src/routes/check-recognition.ts`, attach them as `meta.turns` on each `usage` event, and flush any remaining turns as one zero-cost `teach-asr` voice row when the recognition socket closes. Existing `span.ts` (`ioOf`) automatically maps `meta.turns` into `input.value` and `metadata.turns`.
2. **Thread `sessionRef` + `worksheetId` cleanly without breaking standalone evals:**
   - `CallMeta` in `backend/src/brain/call.ts` gains optional `worksheetId?: string`, written into `usage.meta.worksheetId` when `!d.privateText`.
   - `voiceRow` in `backend/src/voice/usage.ts` gains optional `worksheetId?: string`, written into `meta.worksheetId`.
   - `span.ts` (`buildMetadata`) includes `worksheetId` when present on `r.meta.worksheetId`.
   - `check-session.ts` creates `const id = randomUUID()` first, passes `sessionRef: id` into `createTalkSession`, and exposes the active session's `worksheetId` (`prepared.item.id`) through `claimMic` so `check-recognition.ts` attaches both `ref: session` and `worksheetId`.
   - `runner.ts` forwards `sessionRef` + `item.id` (`worksheetId`) to `readAnswer` and `speakTurn`; when `sessionRef` is omitted (evals/unit tests), `teach-speak` keeps `ref: item.id` and `teach-read` keeps `ref: ''` with no `worksheetId` metadata.

## Slice Order & Dependencies

1. **Slice 1 — Metadata plumbing (`call.ts`, `voice/usage.ts`, `tracing/span.ts`)** + unit tests proving `worksheetId` exports to Phoenix metadata while staying absent when omitted or private.
2. **Slice 2 — `teach-asr` transcript buffering & close flush (`voice/recognition.ts`, `routes/check-recognition.ts`)** + unit tests proving final transcripts attach once, unheard/partial are ignored, close flushes trailing turns, and `worksheetId` + `session` attach.
3. **Slice 3 — Unified `session.id` + `worksheetId` across `check-session.ts`, `runner.ts`, `reader.ts`, `speaker.ts`** + end-to-end Phoenix `startTracingLoop` + `fake-server.ts` integration test (`check-talk-tracing.test.ts`) proving `ASR`, `SESSION`, and `PRIVACY` (Diary dictation remains redacted).

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Existing T149/T155 unit/eval tests expect old `ref` or `meta` | Medium | Keep `sessionRef` optional; standalone callers keep identical defaults |
| Duplicate transcript recorded on repeated provider event or double close | Low | Reuse `seen` set in `recognition.ts` + single-drain `buf.take()` in `makeTurnBuffer` + idempotent close guard |
| `worksheetId` accidentally written on private dictation rows | High | Guard with `!d.privateText` in `call.ts` and assert Diary dictation privacy in `PRIVACY` test |

## Workflow & Roles

- **Implementer:** Gemini Helium (High) in `~/Work/agent/t175/wt`
- **Independent Reviewer & Grader:** Codex `gpt-6.3-astra` (Medium) in `~/Work/agent/t175/review`
- **Coordinator:** Judges findings, runs `full-check.sh T175` serially, and prepares PR (parent merges).
