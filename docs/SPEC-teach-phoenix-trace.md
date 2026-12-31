# SPEC: Teaching Talk Traces in Phoenix (T175) — V1

Status: approved by the parent on 2026-12-30 (include `worksheetId` in `metadata` on in-session spans; Diary dictation stays text-redacted; Gemini Helium High implements, Codex gpt-6.3-astra Medium reviews, coordinator judges findings).
Module id: `teach-phoenix-trace` (see `docs/SPEC-roadmap-2026-12.md`). Plan: [plan-teach-phoenix-trace.md](../tasks/plan-teach-phoenix-trace.md). Tasks: [todo-teach-phoenix-trace.md](../tasks/todo-teach-phoenix-trace.md).

## 1. Objective

Close the two observability gaps left after T149 and T155 merged so that every turn of a Teaching Talk in `检查作业` is cleanly inspectable and groupable in Phoenix:
1. Attach recognized child speech transcripts to `teach-asr` usage rows (today `teach-asr` spans export with empty `input.value` and `output.value`).
2. Unify `session.id` (`usage.ref`) across all in-session spans of one Teaching Talk (`teach-asr`, `teach-read`, `teach-speak`, and in-session `pick`), instead of mixing `''`, `worksheetId`, and `session`.

Diary dictation (`POST /api/dictation`) remains intentionally text-redacted (`private: true`, V6 rule) and is **not** changed.

## 2. Assumptions Surfaced

1. **`teach-plan` stays keyed to `worksheetId`, and in-session spans carry `metadata.worksheetId`:** `check-prep.ts` runs background planning right after `/api/check/confirm` before the child taps `讲给我听`, so `teach-plan` keeps `ref: worksheetId` (`item.id`), while every call *inside* a live talk session (`teach-asr`, `teach-read`, `teach-speak`) uses the talk's UUID `session` as `ref` (`session.id` in Phoenix) AND includes `worksheetId` in `usage.meta.worksheetId` → Phoenix `attributes.metadata.worksheetId` so a session can always be cross-linked back to its plan.
2. **Minimal additive change to `backend/src/tracing/span.ts`:** `span.ts` already maps `kind === 'voice'` rows with `meta.turns: [{ who: 'child', text }]` into `input.value` + `metadata.turns`. Adding optional `...(r.meta.worksheetId ? { worksheetId: r.meta.worksheetId } : {})` inside `buildMetadata` exposes `worksheetId` cleanly on in-session Phoenix spans without affecting any existing span shape.
3. **Echoes and unheard/blank transcripts are not attached as turns:** Only non-empty final transcripts emitted to the client (`{ type: 'transcript', text }`) are buffered for `teach-asr` (trimmed, capped at 20,000 chars, each stored once). If the recognition socket closes with buffered transcripts and no trailing usage event, one zero-cost `teach-asr` voice row flushes them (matching `voice/transcript.ts` & `SPEC-tracing.md` §2).
4. **Standalone engine/eval calls keep backward compatibility:** `createTalkSession`, `readAnswer`, and `speakTurn` accept an optional `sessionRef?: string`; when omitted (e.g., offline evals or unit tests), `teach-speak` falls back to `item.id` and `teach-read` falls back to `''` (no breaking changes to existing T149 tests/evals).

## 3. Contract & Code Changes

### 3.1 `teach-asr` Transcripts (`backend/src/voice/recognition.ts`, `backend/src/routes/check-recognition.ts`)

- Extend `recognition` options with an optional `onTranscript?: (text: string) => void` (or wrap inside `check-recognition.ts`) triggered when a valid non-empty final transcript (`<= 500` chars) is accepted and sent to the client.
- In `backend/src/routes/check-recognition.ts`:
  - Maintain a `makeTurnBuffer()` per `/ws/check-talk` session.
  - On each accepted final transcript, call `buf.childFinal(text)`.
  - On each provider `usage` event, take waiting turns (`const turns = buf.take()`) and pass `turns.length ? { ..., turns } : ...` to `voiceRow(u, { model: provider.model, purpose: 'teach-asr', ref: session, now: new Date() })`.
  - When the recognition socket closes, if `buf.take()` still has waiting turns, record one zero-cost `teach-asr` voice row (`kind: 'voice'`, `purpose: 'teach-asr'`, `ref: session`, `meta: { turns }`) so the last spoken sentence is never dropped.
  - Each text is clipped at `20_000` chars; no audio bytes are stored; replay stays refused (`hasPrompt: false`).

### 3.2 Unified `session.id` (`backend/src/teach/check-session.ts`, `runner.ts`, `reader.ts`, `speaker.ts`)

- In `backend/src/teach/check-session.ts` (`sessionFor`): generate `const id = randomUUID()` first and pass `sessionRef: id` into `createTalkSession`; also expose `worksheetId` of an active session (`sessionWorksheetId` or returned by `claimMic`) so `check-recognition.ts` attaches `worksheetId` to `teach-asr` usage rows.
- In `backend/src/teach/runner.ts`: accept optional `sessionRef?: string` in `TalkSessionDeps`; forward `sessionRef` to `readAnswer` and `speakTurn`.
- In `backend/src/teach/reader.ts`: accept optional `ref?: string` and `worksheetId?: string`; write `{ purpose: 'teach-read', ref: ref ?? '', ...(worksheetId ? { worksheetId } : {}) }` instead of hardcoded `ref: ''`.
- In `backend/src/teach/speaker.ts`: accept optional `ref?: string` in `SpeakInput`; write `{ purpose: 'teach-speak', ref: ref ?? item.id, ...(ref ? { worksheetId: item.id } : {}) }`.
- In `backend/src/brain/call.ts`: allow optional `worksheetId?: string` in `CallMeta` and include it in `usage.meta` when non-private.
- In `backend/src/voice/usage.ts` & `backend/src/routes/check-recognition.ts`: allow optional `worksheetId?: string` in `voiceRow` metadata so `teach-asr` rows carry `meta.worksheetId`.
- In `backend/src/tracing/span.ts`: pass optional string `r.meta.worksheetId` into `attributes.metadata.worksheetId`.
- Confirm via `rowToSpan` (`backend/src/tracing/span.ts`): all spans for one live teaching talk (`teach-asr`, `teach-read`, `teach-speak`) emit `attributes['session.id'] === session` AND `attributes.metadata.worksheetId === worksheetId`, and `teach-asr` spans emit `attributes['input.value']` containing the child's recognized speech and `attributes.metadata.turns`.

## 4. Tech Stack, Structure, Commands & Code Style

- **Files expected to change:**
  - `backend/src/voice/recognition.ts`
  - `backend/src/routes/check-recognition.ts`
  - `backend/src/teach/check-session.ts`, `backend/src/teach/runner.ts`, `backend/src/teach/reader.ts`, `backend/src/teach/speaker.ts`
  - New test file: `backend/src/routes/check-talk-tracing.test.ts`
  - `tasks/acceptance.yaml`, `tasks/plan-teach-phoenix-trace.md`, `tasks/todo-teach-phoenix-trace.md`, `qa/evidence/T175.yaml`
- **Commands:**
  ```bash
  npm run check:fast
  npm test -w @tutor/backend -- check-talk check-talk-tracing recognition teach
  npm run typecheck
  npm run blast
  npm run verify
  ```
- **Code style:** Pure functions with I/O at edges; modules < 200 lines, functions < 20 lines, nesting ≤ 3. No new npm dependencies.

## 5. Testing Strategy & Seven-Stage Verification Policy

- **TDD:** Write failing integration tests in `backend/src/routes/check-talk-tracing.test.ts` first proving both gaps (empty `teach-asr` `input.value`, mismatched `session.id` on `teach-read`/`teach-speak`), then implement minimal fixes and verify green.
- **Stage policy (`docs/closure.md`):**
  - `quick`: **required** — `npm run check:fast` and targeted backend tests.
  - `full`: **required** — `npm run verify` on clean committed tree.
  - `deep`: **required (targeted)** — offline Phoenix loop test (`startTracingLoop` + `fake-server.ts`) verifying exported spans for a full multi-turn teaching talk share one `session.id`, attach child transcripts once without duplicates, flush trailing turns on close, and keep Diary dictation (`POST /api/dictation`) text-redacted (regression guard).
  - `replay`: **required (included in `npm run verify`)** — existing teach & grading replays unchanged.
  - `live`: **excluded** — zero live provider or live Phoenix calls.
  - `hosted`: **optional / report-only** — GitHub CI runs on PR.
  - `release`: **pending-authority** — parent merges and deploys.

## 6. Boundaries

- **Always:** TDD, keep modules < 200 lines / functions < 20 lines / nesting ≤ 3, preserve Diary dictation privacy (V6), preserve existing T149/T155 evals and tests.
- **Ask first:** Changing Phoenix export protocol, adding `teach-plan` session re-keying, or modifying `qa/src/guards/changes.ts`.
- **Never:** Store audio bytes, leak secrets or diary text into Phoenix, weaken existing guards, or run paid live calls.

## 7. Acceptance Criteria (Binary)

| ID | Yes if | Proof |
|---|---|---|
| `ASR` | Final recognized speech in `/ws/check-talk` is stored once in `usage.meta.turns` on `teach-asr` rows (flushed on close if no trailing usage event arrives), exports as non-empty `input.value` + `metadata.turns` in Phoenix spans, never stores audio or partial/unheard text, and keeps replay refused | unit |
| `SESSION` | In a live Teaching Talk session (`/api/check/talk/*` + `/ws/check-talk`), every `teach-asr`, `teach-read`, and `teach-speak` span exported to Phoenix carries the exact same `session.id` equal to the talk's `session` UUID and `metadata.worksheetId` equal to the sheet's `worksheetId`, while standalone engine calls without `sessionRef` keep backward-compatible defaults | unit |
| `PRIVACY` | Diary dictation (`POST /api/dictation`) continues exporting metadata-only spans with empty `input.value`/`output.value` and zero diary text leaks, and secret redaction still scrubs all configured keys from teach spans | unit |
| `H1` | Parent approves this spec and accepts the Phoenix trace grouping & transcript visibility | human |

## 8. Out of Scope (Deferred)

- **Grouping pre-session `teach-plan` under the later talk `session.id`:** Deferred because planning runs before any talk session starts and one plan can serve multiple replays ("再讲一次").
- **Tracing Diary dictation text in Phoenix:** Explicitly kept redacted per parent decision (2026-12-30).
- **Adding new UI columns on 调用记录:** Existing 调用记录 already renders `meta.turns` as `她 / 猫老师` (`SPEC-tracing.md` §5).

## 9. Decisions Confirmed (2026-12-30)

1. `teach-plan` stays keyed by `worksheetId`, and every in-session span (`teach-asr`, `teach-read`, `teach-speak`) carries `metadata.worksheetId` so a Phoenix session links cleanly back to its plan.
2. Diary dictation (`POST /api/dictation`) remains text-redacted (`private: true`, V6).
