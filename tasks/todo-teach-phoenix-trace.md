# Tasks: Teaching Talk Traces in Phoenix (T175)

Source spec: [SPEC-teach-phoenix-trace.md](../docs/SPEC-teach-phoenix-trace.md)
Plan: [plan-teach-phoenix-trace.md](plan-teach-phoenix-trace.md)

- [x] **T175 Teaching Talk Traces in Phoenix**
  - Accept: ASR teach-asr rows buffer final transcripts into meta.turns, flush on close, export non-empty input.value + metadata.turns and keep replay refused (unit), SESSION live Teaching Talk spans (teach-asr, teach-read, teach-speak) share session.id = session UUID and carry metadata.worksheetId while standalone calls keep defaults (unit), PRIVACY Diary dictation remains text-redacted and secrets stay scrubbed from teach spans (unit), H1 parent approval (human).

## Task 1: Optional `worksheetId` metadata plumbing
- [x] Add optional `worksheetId?: string` to `CallMeta` in `backend/src/brain/call.ts` (included in `meta` only when `!d.privateText`), `voiceRow` in `backend/src/voice/usage.ts`, and `UsageMeta`/`buildMetadata` in `backend/src/tracing/span.ts`.
  - Acceptance: `rowToSpan` emits `attributes.metadata.worksheetId` when present and omits it when absent; private brain calls never store `worksheetId` or text.
  - Verify: `npm test -w @tutor/backend -- span`.

## Task 2: `teach-asr` transcript buffering & close flush
- [x] Add `onTranscript?: (text: string) => void` callback in `backend/src/voice/recognition.ts` when an accepted final transcript is emitted.
- [x] Update `backend/src/routes/check-recognition.ts` to buffer accepted transcripts with `makeTurnBuffer()`, attach `turns` + `worksheetId` on `usage` events, and flush remaining waiting turns as one zero-cost `teach-asr` row on close.
  - Acceptance: `ASR` passes (each accepted final transcript stored once, unheard/partial ignored, trailing turn flushed on close, no audio stored, replay returns 410).
  - Verify: `npm test -w @tutor/backend -- recognition check-talk-tracing`.

## Task 3: Unified `session.id` & `worksheetId` across Teaching Talk
- [x] Update `backend/src/teach/check-session.ts` (`sessionFor`, `claimMic` returning `{ worksheetId }`), `backend/src/teach/runner.ts`, `backend/src/teach/reader.ts`, and `backend/src/teach/speaker.ts`.
- [x] Add `backend/src/routes/check-talk-tracing.test.ts` driving a full multi-turn Teaching Talk + `POST /api/dictation` through `startTracingLoop` + Phoenix `fake-server.ts`.
- [x] Register `T175` in `tasks/acceptance.yaml` and create `qa/evidence/T175.yaml`.
  - Acceptance: `ASR`, `SESSION`, `PRIVACY` pass; `npm run typecheck`, `npm run verify:checks`, and `npm run gate -- T175 --request` clean.
  - Verify: `npm test -w @tutor/backend -- check-talk check-talk-tracing teach span dictation-privacy`.

## Checkpoint: Independent Review & Full Verification
- [ ] Independent Codex `gpt-6.3-astra` (medium) review in `~/Work/agent/t175/review`; coordinator judges findings.
- [ ] Full `npm run verify` + `npm run verify:done -- T175` green on clean committed tree.
- [ ] Independent Codex `gpt-6.3-astra` (medium) grade bound to final verified commit.
