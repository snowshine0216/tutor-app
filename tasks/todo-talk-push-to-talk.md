# Tasks: Push-to-Talk Voice + Typing in Teaching Talk & 拍照读题 (T176)

Source spec: [SPEC-talk-push-to-talk.md](../docs/SPEC-talk-push-to-talk.md)
Plan: [plan-talk-push-to-talk.md](plan-talk-push-to-talk.md)

- [ ] **T176 Push-to-Talk Voice + Typing in Teaching Talk & 拍照读题**
- Accept: FLAG pushToTalk defaults true in settings, persists cleanly, survives rollback and updates 检查作业 and 拍照读题 live (unit), ASR POST /api/talk/transcribe validates 0.3-60s WAV, works with followup off, records talk-asr with meta.turns/ref for Phoenix and writes zero audio to disk (unit), PTT state machine and PushToTalkButton handle hold, release-to-send, slide-up cancel, short tap, 60s cap and unmount cleanup without leaking mic (unit), CHECK 检查作业 Teaching Talk default ON uses 按住说话 + typing without opening /ws/check-talk and OFF restores always-on voice at 1280 and 390 px (ui), READ 拍照读题 with followup ON uses 按住说话 + typing to ask and OFF keeps 语音追问 while followup OFF keeps J19 unchanged (ui), H1 parent approval (human).

## Task 1: `pushToTalk` parent setting
- [x] Add `pushToTalk: true` to `DEFAULT_SETTINGS`, `fromStored`, and `applyPatch` in `backend/src/settings/schema.ts` (update `schema.test.ts` + add setting validation tests).
- [x] Expose `pushToTalk` in `web/src/api.ts`, `web/src/tutor.tsx` (default `true` before settings load), and add `按住说话` toggle in `web/src/pages/Settings.tsx`.
  - Acceptance: `FLAG` unit tests pass; rollback-safe.
  - Verify: `npm test -w @tutor/backend -- settings && npm test -w @tutor/web -- settings`.

## Task 2: Shared WAV validator & `POST /api/talk/transcribe`
- [x] Extract shared WAV decoding (`decodeWav(raw, { minSec, maxSec })`) into `backend/src/voice/wav-decode.ts` and reuse in `backend/src/routes/dictation.ts`.
- [x] Add `backend/src/routes/talk-transcribe.ts` (`POST /api/talk/transcribe`, 0.3–60 s, `purpose: 'talk-asr'`, `meta: { turns: [{ who: 'child', text }] }`, optional `ref`, works with `TUTOR_FOLLOWUP_ENABLED` off) and register in `backend/src/server.ts`.
- [x] Add `backend/src/routes/talk-transcribe.test.ts` (valid/invalid/fuzz WAV, 422 nothing_heard, 503 missing key, 502 error, followup-off allowed, Phoenix span verification, zero disk writes).
  - Acceptance: `ASR` passes; existing `dictation*.test.ts` remain green.
  - Verify: `npm test -w @tutor/backend -- talk-transcribe dictation`.

## Task 3: Reusable `<PushToTalkButton />` & bounded state-machine model
- [x] Add pure state machine `web/src/voice/ptt-state.ts` and bounded model test `web/src/voice/ptt-state.test.ts` covering all interleaved pointer/cancel/short-tap/60s/unmount transitions.
- [x] Add `web/src/voice/usePushToTalk.ts`, `web/src/voice/PushToTalkButton.tsx`, `web/src/voice/ptt.css`, and `web/src/voice/ptt.test.tsx`.
  - Acceptance: `PTT` passes; mic always releases on cancel/unmount/error; iPad touch CSS rules applied.
  - Verify: `npm test -w @tutor/web -- ptt`.

## Checkpoint 1: Settings, Transcribe API & PTT Component
- [x] `npm run typecheck` and targeted `backend` + `web` tests pass.

## Task 4: Wire into `检查作业` Teaching Talk & `拍照读题`
- [x] Update `web/src/check/Items.tsx`, `web/src/check/TalkPanel.tsx`, and `web/src/check/check-controller.ts` (default ON skips `beginCheckMic()`, renders `<PushToTalkButton>` beside `<AnswerBox>`, interrupts tutor speech on press, pauses silence watchdog while recording/transcribing, sends `{ type: 'child', text }` on release; OFF keeps always-on `/ws/check-talk`).
- [x] Update `web/src/reading/FollowUp.tsx` (when `followup` ON and `pushToTalk` ON, renders `<PushToTalkButton>` beside `继续提问` and submits recognized text to `/api/read/ask`; OFF keeps `语音追问`; `Talk.tsx` untouched).
- [x] Add UI tests covering both ON and OFF modes in `check` and `reading`.
  - Acceptance: Both ON and OFF modes verified in unit tests; `Talk.tsx` untouched.
  - Verify: `npm test -w @tutor/web -- check reading ptt`.

## Task 5: Offline E2E Journeys, Feature Map & Evidence
- [x] Ensure `qa/e2e/server.ts` serves deterministic fake ASR on `POST /api/talk/transcribe`.
- [x] Extend `qa/e2e/journeys/j28-check-talk.spec.ts` (default ON press-and-hold + typing + zero `/ws/check-talk` traffic + toggle OFF always-on voice at 1280 & 390 px) and add 拍照读题 PTT step in `j11` / reading journey (verifying `J19` stays unchanged when `followup` is off).
- [x] Update `.claude/skills/verify-tutor/features/` docs and `README.md`, run `npm run feature-map`, register `T176` in `tasks/acceptance.yaml`, and create `qa/evidence/T176.yaml`.
  - Acceptance: `CHECK` and `READ` pass; `npm run feature-map` clean; `npm run gate -- T176 --request` has zero gaps.
  - Verify: `npm run verify:e2e -- --grep 'J28 |J19 |J11 '` and `npm run gate -- T176 --request`.

## Checkpoint 2: Independent Review & Full Verification
- [ ] Independent Codex `gpt-6.3-astra` (medium) review in `~/Work/agent/t176/review`; coordinator judges findings.
- [ ] Full `npm run verify` + `npm run verify:done -- T176` green on clean committed tree.
- [ ] Independent Codex `gpt-6.3-astra` (medium) grade bound to final verified commit.
