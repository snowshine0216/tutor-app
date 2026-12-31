# SPEC: Push-to-Talk Voice + Typing in Teaching Talk & 拍照读题 (T176) — V1

Status: approved by the parent on 2026-12-30 (WeChat-style press-and-hold, release immediately sends; toggle in 设置 default ON; 检查作业 Teaching Talk + 拍照读题, defer 聊一聊; Gemini Helium High implements, Codex gpt-6.3-astra Medium reviews, coordinator judges findings).
Updated by [SPEC-voice-and-chat.md](SPEC-voice-and-chat.md) (section 2, T189): one microphone stays open per talk instead of opening on each press.
Module id: `talk-push-to-talk` (see `docs/SPEC-roadmap-2026-12.md`). Plan: [plan-talk-push-to-talk.md](../tasks/plan-talk-push-to-talk.md). Tasks: [todo-talk-push-to-talk.md](../tasks/todo-talk-push-to-talk.md).

## 1. Objective

In always-on voice mode, background room noise and premature VAD pauses make it harder for AI speech recognition to capture a 7-year-old's full answer cleanly. Add a reusable **WeChat-style press-and-hold voice button** ("按住说话", release to send, slide up to cancel) alongside text typing, controlled by a parent toggle in **`设置` (default ON)**:
- Wired into **`检查作业` Teaching Talk (`TalkPanel`)** and **`拍照读题` (`FollowUp`)**, and designed as a clean shared component ready for upcoming **T151** and **Module 5 (`read-teach-talk`)**.
- **`聊一聊` (`Talk.tsx`) is explicitly deferred.**
- When the parent turns the toggle **OFF** in `设置`, both pages fall back to their existing always-on voice behavior unchanged.

## 2. Assumptions Surfaced

1. **Dedicated talk transcription route (`POST /api/talk/transcribe`) reusing T160's Qwen ASR:**
   - Why not reuse `POST /api/dictation` verbatim? `POST /api/dictation` runs a second LLM pass (`correctHeard`, tuned for Chinese diary prose) that can alter short math/English answers (e.g. `"B"`, `"12"`, `"cat"`), and marks `private: true` (hiding text from Phoenix).
   - `POST /api/talk/transcribe` reuses T160's exact 16 kHz mono PCM WAV decoder (`decodeWav`) and `qwenSpeechProvider` (1 fast ASR call, no diary prose rewriter), enforces a 60-second max clip for talk answers, and records `purpose: 'talk-asr'` in `usage` with `meta: { turns: [{ who: 'child', text }] }` and optional `ref` (e.g., the Teaching Talk `session` UUID!) so Phoenix traces it cleanly alongside `teach-read`/`teach-speak`!
2. **Parent setting in `设置` (default ON, rollback-safe):**
   - `pushToTalk: boolean` in `settings` JSON (`DEFAULT_SETTINGS.pushToTalk = true`).
   - Older releases ignore unknown keys in `settings.json`, so rollback is 100% safe.
   - Toggling `按住说话模式` in `设置` updates `TutorProvider` immediately via `applySettings`.
3. **Behavior in `检查作业` Teaching Talk (`TalkPanel`) when `pushToTalk` is ON (default):**
   - Tapping `讲给我听` does **not** auto-open the always-on `/ws/check-talk` streaming mic (saving Seeduplex idle audio cost and preventing room-noise/echo triggers).
   - `TalkPanel` keeps the existing text input (`写下你的想法` + `发送`) AND shows the prominent **`按住说话`** button right beside/above it.
   - Pressing & holding `按住说话`: immediately stops tutor read-aloud speech, opens the mic, records 16 kHz PCM frames (max 60 s, auto-sends at 60 s), and displays a live recording hint (`松开发送 · 上滑取消`).
   - Sliding pointer upward ≥ 50 px switches hint to `松开取消` and cancels without sending on release.
   - Releasing after < 0.3 s cancels gently (`说话时间太短，按住再说一次。`) without calling ASR or spending anything.
   - Releasing after ≥ 0.3 s encodes WAV → calls `POST /api/talk/transcribe` → submits `{ type: 'child', text }` directly to `POST /api/check/talk/event` (the exact same path as typing!).
   - If ASR returns nothing heard or fails, shows a gentle non-blocking hint (`没有听清，再按住说一次，或者打字吧。`) and keeps typing ready.
   - Keyboard accessibility fallback: pressing Space/Enter on the focused button toggles start/stop recording (so keyboard users aren't locked out of pointer-hold).
   - Silence watchdog: when `pushToTalk` is ON, do not auto-fire `unheard`/echo mic loops; existing gentle silence prompt still respects active recording (`recording` pauses the silence timer so she is never interrupted mid-sentence!).
4. **Behavior in `拍照读题` (`FollowUp`) when `pushToTalk` is ON (default):**
   - Follow-up visibility stays strictly governed by `TUTOR_FOLLOWUP_ENABLED` (T145 unchanged: when `TUTOR_FOLLOWUP_ENABLED` is off, `FollowUp` remains hidden and `POST /api/talk/transcribe` is still allowed for `检查作业` Teaching Talk, which works with follow-up off).
   - When `TUTOR_FOLLOWUP_ENABLED` is ON and `pushToTalk` is ON: `FollowUp` keeps its `继续提问` text box + `提问` button and replaces the always-on `语音追问` button with the same reusable **`按住说话`** button (plus a quiet secondary link or setting note; release transcribes via `POST /api/talk/transcribe` and submits the question directly to `POST /api/read/ask` — exact same path as typing!).
   - When `TUTOR_FOLLOWUP_ENABLED` is ON and `pushToTalk` is OFF: existing always-on `语音追问` (`/ws/voice`) works identically to today.
5. **Existing T155 always-on mic tests & J28:**
   - Because `pushToTalk` defaults to **ON**, existing always-on `/ws/check-talk` behavior must remain tested with `pushToTalk: false`, while the default ON flow is verified by new unit tests and Playwright E2E coverage (extending J28 / adding push-to-talk steps at 1280 px & 390 px).

## 3. Contract & Design

### 3.1 Settings (`backend/src/settings/schema.ts`, `web/src/pages/Settings.tsx`, `web/src/tutor.tsx`)

- Add `pushToTalk: true` to `DEFAULT_SETTINGS` (`fromStored` defaults missing/non-boolean to `true`; `applyPatch` validates `typeof v === 'boolean'`).
- Add `pushToTalk: boolean` to `Tutor` context (`web/src/tutor.tsx`, default `true` until settings load so the UI never flashes always-on mode).
- In `web/src/pages/Settings.tsx`: add a toggle section `按住说话` (`打开后，在检查作业讲题和拍照读题里按住按钮说话、松开发送，也可以直接打字；关闭后恢复持续收音。`), default ON.

### 3.2 Backend Route (`backend/src/routes/talk-transcribe.ts`, registered in `backend/src/server.ts`)

- **`POST /api/talk/transcribe`**
  - Request body (`.strict()`): `{ audio: string, ref?: string }` (base64 16 kHz mono 16-bit PCM WAV, duration `0.3 s .. 60 s`, reusing shared WAV validation helper extracted cleanly from `backend/src/routes/dictation.ts`).
  - `ref`: optional UUID/short string (`max 80`, e.g. Teaching Talk `session` ID or `lesson.id`).
  - Uses `deps.speech` / `qwenSpeechProvider` (same provider interface as T160; returns `503 { code: 'provider_unavailable', missing: 'DASHSCOPE_API_KEY' }` if unset).
  - Returns:
    - `200 { text: string }` when non-empty speech recognized (`<= 500` chars).
    - `422 { code: 'nothing_heard' }` when ASR returns empty/whitespace.
    - `400 { code: 'bad_request' }` on malformed WAV / out-of-range duration (<0.3 s or >60 s) / invalid payload.
    - `502 { code: 'speech_failed' }` on upstream ASR error.
  - Usage & Phoenix tracing: writes `kind: 'voice'`, `purpose: 'talk-asr'`, `ref`, billing via `speechCost`, and `meta: { turns: [{ who: 'child', text }] }` (when `ok && text`) — no audio written to disk, secrets redacted.
  - Works even when `TUTOR_FOLLOWUP_ENABLED` is off (needed for `检查作业` Teaching Talk!).

### 3.3 Reusable Frontend Component (`web/src/voice/PushToTalkButton.tsx`, `web/src/voice/usePushToTalk.ts`)

- Reusable hook + button (`PushToTalkButton`):
  - Props: `{ disabled?: boolean; refId?: string; onStart?: () => void; onText: (text: string) => void; onStatus?: (msg: string) => void }`.
  - Pure state machine (`web/src/voice/ptt-state.ts`): `idle` → `opening` → `recording` ↔ `cancelling` → `transcribing` → `idle`.
  - Pointer events (`onPointerDown` with `setPointerCapture`, `onPointerMove` checking `startY - clientY >= 50`, `onPointerUp`, `onPointerCancel`, plus `touch-action: none` and `user-select: none` in CSS so iPad Safari never triggers text selection or scroll while holding!).
  - Captures 16 kHz PCM via `web/src/audio/mic.ts` + `web/src/dictation/wav.ts` (`encodeWav16k`, `bytesToBase64`, capped at 60 s).
  - Releases mic stream immediately on pointer up / cancel / unmount (never leaves the iPad mic indicator stuck on!).
  - Sends to `POST /api/talk/transcribe` (abortable on unmount); calls `onText(text)` on success.
- **Wiring in `检查作业` (`web/src/check/Items.tsx`, `TalkPanel.tsx`, `check-controller.ts`):**
  - When `tutor.pushToTalk` is `true`: `Items.tsx` does **not** call `beginCheckMic()` on `讲给我听`; `TalkPanel` renders `<PushToTalkButton>` alongside `<AnswerBox>` (typing), calling `controller.current?.interrupt()` on press, pausing silence timer while recording/transcribing, and sending `{ type: 'child', text }` on result.
  - When `tutor.pushToTalk` is `false`: exact existing `beginCheckMic()` + always-on `/ws/check-talk` + `<AnswerBox>` behavior.
- **Wiring in `拍照读题` (`web/src/reading/FollowUp.tsx`):**
  - When `tutor.followup` is `true` and `tutor.pushToTalk` is `true`: renders `<PushToTalkButton>` alongside the `继续提问` input + `提问` button; on recognized text, calls the same `ask(text)` submission path to `/api/read/ask` (stopping any read-aloud first).
  - When `tutor.followup` is `true` and `tutor.pushToTalk` is `false`: existing `语音追问` (`/ws/voice`) button unchanged.

## 4. Tech Stack, Structure, Commands & Code Style

- **Files expected to change/add:**
  - `backend/src/settings/schema.ts` (+ update `schema.test.ts`)
  - `backend/src/voice/wav-decode.ts` (shared WAV validator extracted from `dictation.ts`), `backend/src/routes/talk-transcribe.ts`, `backend/src/server.ts`, `backend/src/routes/talk-transcribe.test.ts`
  - `web/src/voice/ptt-state.ts`, `web/src/voice/usePushToTalk.ts`, `web/src/voice/PushToTalkButton.tsx`, `web/src/voice/ptt.css` (+ tests)
  - `web/src/tutor.tsx`, `web/src/api.ts`, `web/src/pages/Settings.tsx`
  - `web/src/check/Items.tsx`, `web/src/check/TalkPanel.tsx`, `web/src/check/check-controller.ts`
  - `web/src/reading/FollowUp.tsx`
  - `qa/e2e/server.ts` (ensure fake speech provider serves `/api/talk/transcribe` deterministically offline), `qa/e2e/journeys/j28-check-talk.spec.ts` (and/or dedicated PTT steps), `.claude/skills/verify-tutor/features/j28-check-talk.md`, `j11-reading.md` / `README.md`, `qa/feature-map.yaml`, `tasks/acceptance.yaml`, `qa/evidence/T176.yaml`.
- **Commands:** `npm run check:fast`, `npm test`, `npm run typecheck`, `npm run feature-map`, `npm run verify:e2e -- --grep 'J28 '`, `npm run blast`, `npm run verify`.
- **Code style:** Pure functions with I/O at edges; modules < 200 lines, functions < 20 lines, nesting ≤ 3. No new npm dependencies.

## 5. Testing Strategy & Seven-Stage Verification Policy

- **TDD:** Failing tests first for `pushToTalk` setting, `/api/talk/transcribe` validation/billing/tracing, `ptt-state` state machine (press/hold/slide-cancel/short-tap/60s-cap/unmount), `TalkPanel` & `FollowUp` both ON and OFF modes, and Playwright E2E at 1280 px & 390 px.
- **Stage policy (`docs/closure.md`):**
  - `quick`: **required** — `npm run check:fast`, targeted unit tests.
  - `full`: **required** — `npm run verify` on clean committed tree.
  - `deep`: **required (targeted)** — bounded state-machine model test for `ptt-state` (interleaved pointerdown/move/up/cancel/unmount/busy transitions guarantee mic always closes and cancelled clips never send); fuzz/invalid-input tests on `POST /api/talk/transcribe` (bad base64, wrong sample rate, <0.3 s, >60 s, oversized payload).
  - `replay`: **required (included in `npm run verify`)** — offline fake speech provider replays PTT flows; existing reading/teach replays unchanged.
  - `live`: **optional / parent-approved** — one manual iPad Safari press-and-hold check on the family server after merge (~¥0.01 Qwen ASR).
  - `hosted`: **optional / report-only** — GitHub CI runs on PR.
  - `release`: **pending-authority** — parent merges and deploys.

## 6. Boundaries

- **Always:** TDD, keep modules < 200 lines / functions < 20 lines / nesting ≤ 3, release mic on cancel/unmount/blur, never alter `聊一聊` (`Talk.tsx`), keep `TUTOR_FOLLOWUP_ENABLED` off-behavior intact (`J19`), update feature docs + `npm run feature-map`.
- **Ask first:** Changing `聊一聊`, adding new dependencies, changing `qa/src/guards/changes.ts`, or running live ASR tests.
- **Never:** Store audio on disk, break always-on fallback when `pushToTalk` is OFF, break typing input, or spend paid API budget without approval.

## 7. Acceptance Criteria (Binary)

| ID | Yes if | Proof |
|---|---|---|
| `FLAG` | `pushToTalk` defaults to `true` in `settings`, persists cleanly via `GET/PUT /api/settings`, survives rollback, rejects non-boolean with `400`, and toggling it in `设置` updates `检查作业` Teaching Talk and `拍照读题` immediately | unit |
| `ASR` | `POST /api/talk/transcribe` validates 16 kHz mono WAV (0.3–60 s), works with `TUTOR_FOLLOWUP_ENABLED` off, returns `200 { text }` / `422 nothing_heard` / `503 provider_unavailable` / `400 bad_request`, writes `talk-asr` usage with `meta.turns` and `ref` for Phoenix, and writes zero audio to disk | unit |
| `PTT` | Pure PTT state machine and `PushToTalkButton` hold-to-record, release-to-send, slide-up-to-cancel (≥ 50 px), short-tap (< 0.3 s) ignore, 60 s auto-stop, and unmount/error cleanup always release the mic and never send cancelled audio | unit |
| `CHECK` | In `检查作业` Teaching Talk (1280 & 390 px), default ON shows `按住说话` alongside typing without opening `/ws/check-talk`, hold→release transcribes and advances the talk step, typing works alongside it, and turning `pushToTalk` OFF restores always-on `/ws/check-talk` (J28 passes) | ui |
| `READ` | In `拍照读题` (with `TUTOR_FOLLOWUP_ENABLED` on), `pushToTalk` ON shows `按住说话` alongside `继续提问` and submits recognized speech to `/api/read/ask`; `pushToTalk` OFF keeps existing `语音追问`; with `TUTOR_FOLLOWUP_ENABLED` off, `J19` stays unchanged | ui |
| `H1` | Parent approves this spec and accepts the press-and-hold UX on iPad | human |

## 8. Out of Scope (Deferred)

- **`聊一聊` (`Talk.tsx`) press-to-talk & text box:** Deferred per parent decision (2026-12-30).
- **Wiring `PushToTalkButton` into T151 (`看整句意思` short chat) and Module 5 (`read-teach-talk`):** Will plug straight into `<PushToTalkButton>` once T151/T159 land.
- **Showing an editable transcript preview before sending (like Diary's `VoiceBox`):** Deferred — WeChat-style release-to-send sends immediately to keep the conversation brisk for a 7-year-old; typing remains right beside it if she prefers to edit/type.

## 9. Decisions Confirmed (2026-12-30)

1. Release immediately sends the recognized text (WeChat-style, no extra confirm tap), with typing right beside it.
2. `按住说话` appears immediately in `检查作业` Teaching Talk on the family server today, and in `拍照读题` whenever `TUTOR_FOLLOWUP_ENABLED` is enabled (and plugs directly into T151 / Module 5 `read-teach-talk`).
3. `聊一聊` (`Talk.tsx`) is deferred.
