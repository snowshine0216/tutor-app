# Implementation Plan: Push-to-Talk Voice + Typing in Teaching Talk & 拍照读题 (T176)

Source spec: [SPEC-talk-push-to-talk.md](../docs/SPEC-talk-push-to-talk.md)
Task checklist: [todo-talk-push-to-talk.md](todo-talk-push-to-talk.md)

## Overview

Add a reusable WeChat-style press-and-hold voice button (`按住说话`, release immediately sends, slide up ≥ 50 px cancels) alongside text typing, gated by a parent setting `pushToTalk` in `设置` (default **ON**). Wire it into `检查作业` Teaching Talk (`TalkPanel`) and `拍照读题` (`FollowUp`), keeping `聊一聊` (`Talk.tsx`) untouched and restoring always-on mic when the setting is OFF.

## Architecture Decisions

1. **Parent setting (`pushToTalk`, default `true`):** Add `pushToTalk: true` to `DEFAULT_SETTINGS` in `backend/src/settings/schema.ts`, expose on `Tutor` context (`web/src/tutor.tsx`, default `true` before settings resolve so UI never flashes always-on mode), and render a toggle in `web/src/pages/Settings.tsx`.
2. **Dedicated fast ASR route (`POST /api/talk/transcribe`):** Extract shared 16 kHz mono WAV decoding (`backend/src/voice/wav-decode.ts`) from `dictation.ts` (0.3–60 s cap for talk), reuse `qwenSpeechProvider` without Diary's `correctHeard` prose rewriter, allow calls even when `TUTOR_FOLLOWUP_ENABLED` is off (needed for `检查作业` Teaching Talk), and record `purpose: 'talk-asr'` with `meta: { turns: [{ who: 'child', text }] }` and optional `ref` for Phoenix tracing.
3. **Pure state machine + reusable `<PushToTalkButton />`:**
   - `web/src/voice/ptt-state.ts`: pure reducer (`idle | opening | recording | cancelling | transcribing`) with deterministic transitions for pointerdown, slide-up cancel (`startY - y >= 50`), short tap (`< 300 ms`), 60 s auto-stop, release, unmount, and error.
   - `web/src/voice/usePushToTalk.ts` + `PushToTalkButton.tsx` + `ptt.css`: pointer capture + `touch-action: none` + `user-select: none` for iPad Safari, keyboard Space/Enter fallback, reuses `web/src/audio/mic.ts` + `web/src/dictation/wav.ts`, guarantees mic stream release on cancel/unmount/error.
4. **Clean wiring without breaking `pushToTalk: false` fallback or `J19`:**
   - `检查作业` (`Items.tsx`, `TalkPanel.tsx`, `check-controller.ts`): when `pushToTalk` is ON, do not open `/ws/check-talk` on `讲给我听`; show `<PushToTalkButton>` beside `<AnswerBox>`, pause silence timer during hold/transcribe, stop tutor speech on press, and submit `{ type: 'child', text }` on release. When OFF, run existing `beginCheckMic()` + `/ws/check-talk`.
   - `拍照读题` (`FollowUp.tsx`): when `followup` is ON and `pushToTalk` is ON, show `<PushToTalkButton>` beside `继续提问` and submit recognized text directly to `POST /api/read/ask`. When `pushToTalk` is OFF, keep existing `语音追问` (`/ws/voice`). When `followup` is OFF, `FollowUp` stays hidden (`J19` unchanged).

## Slice Order & Dependencies

1. **Slice 1 — `pushToTalk` setting (schema, Tutor context, Settings UI)** + unit tests (`FLAG`).
2. **Slice 2 — Shared WAV decoder & `POST /api/talk/transcribe` route** + unit/fuzz/Phoenix tests (`ASR`).
3. **Slice 3 — Pure `ptt-state` machine, bounded model test & reusable `<PushToTalkButton />`** (`PTT`).
4. **Slice 4 — Wire into `检查作业` Teaching Talk (`TalkPanel`) & `拍照读题` (`FollowUp`)** + web unit tests.
5. **Slice 5 — Offline fake speech E2E wiring, Playwright journeys (J28 + 拍照读题 PTT + J19 regression), feature docs, feature map & T176 evidence** (`CHECK`, `READ`).

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Existing J28 tests assume always-on `/ws/check-talk` on default settings | High | Update J28 to test default ON push-to-talk AND explicitly test toggling `pushToTalk: false` for always-on `/ws/check-talk` so both paths stay proven |
| iPad Safari triggers text selection or page scroll during long press | High | Apply `touch-action: none`, `user-select: none`, `-webkit-user-select: none`, `-webkit-touch-callout: none`, and `setPointerCapture` |
| Mic stays open if pointer leaves window, call fails, or user navigates away | High | Handle `pointercancel`, `blur`, and unmount cleanup in `usePushToTalk`; prove with bounded state-machine model test |
| Silence watchdog interrupts child while holding `按住说话` | Medium | Expose `pauseSilence` / `resumeSilence` on `check-controller` while PTT is `opening`/`recording`/`transcribing` |

## Workflow & Roles

- **Implementer:** Gemini Helium (High) in `~/Work/agent/t176/wt`
- **Independent Reviewer & Grader:** Codex `gpt-6.3-astra` (Medium) in `~/Work/agent/t176/review`
- **Coordinator:** Judges findings, runs `full-check.sh T176` serially, and prepares PR (parent merges).
